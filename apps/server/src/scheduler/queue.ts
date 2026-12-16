/**
 * 任务队列与并发控制。
 * - 统一入口 enqueue()，流程执行 / 定时触发都入队
 * - 并发上限来自 config/app.json scheduler.maxConcurrentRuns
 * - 失败按指数退避重试（retry_delay_ms * 2^attempts），不静默吞错
 * - 状态变更追加事件到 run_events（run_id = job id），可回放
 */
import { randomUUID } from 'node:crypto';
import { db } from '../db.js';
import { appendEvent } from '../events.js';
import { loadAppConfig } from '../config.js';
import { executeFlow } from '../flow/engine.js';
import { getFlow } from '../flow/store.js';

const cfg = loadAppConfig();
const MAX_CONCURRENT = cfg.scheduler?.maxConcurrentRuns ?? 2;
const TICK_MS = 500;

export interface Job {
  id: string;
  kind: string;
  refId: string;
  payload: Record<string, unknown>;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'retrying';
  priority: number;
  attempts: number;
  maxAttempts: number;
  retryDelayMs: number;
  error: string | null;
  resultRef: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  nextRetryAt: string | null;
}

function now(): string { return new Date().toISOString(); }

function rowToJob(r: Record<string, unknown>): Job {
  return {
    id: r.id as string, kind: r.kind as string, refId: r.ref_id as string,
    payload: JSON.parse(r.payload_json as string) as Record<string, unknown>,
    status: r.status as Job['status'], priority: r.priority as number,
    attempts: r.attempts as number, maxAttempts: r.max_attempts as number,
    retryDelayMs: r.retry_delay_ms as number, error: (r.error as string) ?? null,
    resultRef: (r.result_ref as string) ?? null,
    createdAt: r.created_at as string, startedAt: (r.started_at as string) ?? null,
    finishedAt: (r.finished_at as string) ?? null, nextRetryAt: (r.next_retry_at as string) ?? null,
  };
}

export function enqueue(
  kind: string,
  refId: string,
  payload: Record<string, unknown> = {},
  options: { priority?: number; maxAttempts?: number; retryDelayMs?: number } = {},
): Job {
  const id = randomUUID();
  const at = now();
  db.prepare(
    `INSERT INTO job_queue (id, kind, ref_id, payload_json, status, priority, attempts,
       max_attempts, retry_delay_ms, created_at)
     VALUES (?, ?, ?, ?, 'queued', ?, 0, ?, ?, ?)`,
  ).run(id, kind, refId, JSON.stringify(payload), options.priority ?? 0,
    options.maxAttempts ?? 3, options.retryDelayMs ?? 1000, at);
  appendEvent(id, 'run/start', { kind: 'job-enqueued', jobKind: kind, refId });
  return getJob(id)!;
}

export function getJob(id: string): Job | null {
  const row = db.prepare('SELECT * FROM job_queue WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? rowToJob(row) : null;
}

export function listJobs(limit = 50): Job[] {
  const rows = db.prepare('SELECT * FROM job_queue ORDER BY created_at DESC LIMIT ?').all(limit) as Record<string, unknown>[];
  return rows.map(rowToJob);
}

/** 队列统计（供运维面板）。 */
export function queueStats(): Record<string, number> {
  const rows = db.prepare('SELECT status, COUNT(*) AS n FROM job_queue GROUP BY status').all() as Array<{ status: string; n: number }>;
  const out: Record<string, number> = { queued: 0, running: 0, completed: 0, failed: 0, retrying: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}

function updateJob(id: string, fields: Record<string, string | number | null>): void {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const values: Array<string | number | null> = keys.map((k) => fields[k]);
  db.prepare(`UPDATE job_queue SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
    .run(...values, id);
}

/** 执行单个 job；抛错由 tick 捕获并进入重试。 */
async function executeJob(job: Job): Promise<void> {
  updateJob(job.id, { status: 'running', attempts: job.attempts + 1, started_at: now(), error: null });
  appendEvent(job.id, 'node/start', { kind: 'job-start', jobKind: job.kind, refId: job.refId, attempts: job.attempts + 1 });

  if (job.kind === 'flow-run') {
    const flow = getFlow(job.refId);
    if (!flow) throw new Error(`流程不存在: ${job.refId}`);
    const state = await executeFlow(flow.definition);
    if (state.status === 'failed') {
      throw new Error(state.steps.find((s) => s.status === 'failed')?.error ?? '流程执行失败');
    }
    updateJob(job.id, { result_ref: state.runId });
  } else {
    // orchestration / timer 等 kind：队列只记账，实际执行由各自模块触发后回填。
    appendEvent(job.id, 'llm/result', { kind: 'job-delegated', jobKind: job.kind, refId: job.refId });
  }
}

let timer: ReturnType<typeof setInterval> | null = null;
let running = 0;

/** 一次 tick：先把到期重试改回 queued，再按并发上限领取任务。 */
export async function tick(): Promise<void> {
  // 到期重试
  const due = db.prepare(
    "SELECT id FROM job_queue WHERE status = 'retrying' AND next_retry_at <= ?",
  ).all(now()) as Array<{ id: string }>;
  for (const r of due) updateJob(r.id, { status: 'queued', next_retry_at: null });

  const capacity = MAX_CONCURRENT - running;
  if (capacity <= 0) return;

  const jobs = db.prepare(
    "SELECT * FROM job_queue WHERE status = 'queued' ORDER BY priority DESC, created_at ASC LIMIT ?",
  ).all(capacity) as Record<string, unknown>[];

  for (const row of jobs) {
    const job = rowToJob(row);
    // 抢占式标记 running（单进程内 tick 串行，无竞态）
    updateJob(job.id, { status: 'running' });
    running++;
    void executeJob(job)
      .then(() => {
        updateJob(job.id, { status: 'completed', finished_at: now() });
        appendEvent(job.id, 'run/end', { kind: 'job-completed', jobKind: job.kind, refId: job.refId });
      })
      .catch((e: Error) => {
        const attempts = job.attempts + 1;
        if (attempts < job.maxAttempts) {
          const delay = job.retryDelayMs * Math.pow(2, attempts - 1);
          updateJob(job.id, {
            status: 'retrying', attempts, error: e.message.slice(0, 500),
            next_retry_at: new Date(Date.now() + delay).toISOString(), started_at: null,
          });
          appendEvent(job.id, 'run/error', { kind: 'job-retry', attempts, delayMs: delay, message: e.message.slice(0, 500) });
        } else {
          updateJob(job.id, { status: 'failed', attempts, error: e.message.slice(0, 500), finished_at: now() });
          appendEvent(job.id, 'run/error', { kind: 'job-failed', attempts, message: e.message.slice(0, 500) });
        }
      })
      .finally(() => { running--; });
  }
}

export function startQueueWorker(): void {
  if (timer) return;
  if (!cfg.scheduler?.enabled) return;
  timer = setInterval(() => { void tick(); }, TICK_MS);
  timer.unref?.();
  console.log(`[queue] started, maxConcurrent=${MAX_CONCURRENT}`);
}

export function stopQueueWorker(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
