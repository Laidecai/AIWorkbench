/**
 * 定时任务调度器（5 段 cron：min hour dom mon dow）。
 * - 零依赖自实现 cron 解析：支持 * / n / n,m / *\/step
 * - 每分钟 tick 一次，扫描 enabled 且 next_run_at 到期的任务，入队执行
 * - 时区固定用 app.json scheduler.timezone（默认 Asia/Shanghai），用 Intl 计算本地分钟
 * - 所有触发写事件（run_id = scheduled job id）
 */
import { randomUUID } from 'node:crypto';
import { db } from '../db.js';
import { appendEvent } from '../events.js';
import { loadAppConfig } from '../config.js';
import { enqueue } from './queue.js';

const cfg = loadAppConfig();
const TZ = cfg.scheduler?.timezone ?? 'Asia/Shanghai';
const TICK_MS = 30_000; // 30s 扫描，保证分钟级触发不漏

export interface ScheduledJob {
  id: string;
  name: string;
  flowId: string;
  cron: string;
  enabled: boolean;
  timezone: string;
  lastRunAt: string | null;
  nextRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function now(): string { return new Date().toISOString(); }

function rowToJob(r: Record<string, unknown>): ScheduledJob {
  return {
    id: r.id as string, name: r.name as string, flowId: r.flow_id as string,
    cron: r.cron as string, enabled: Boolean(r.enabled), timezone: r.timezone as string,
    lastRunAt: (r.last_run_at as string) ?? null, nextRunAt: (r.next_run_at as string) ?? null,
    createdAt: r.created_at as string, updatedAt: r.updated_at as string,
  };
}

/** 解析 cron 段为允许值集合。 */
function parseField(field: string, min: number, max: number): number[] {
  const out = new Set<number>();
  for (const part of field.split(',')) {
    const [base, stepStr] = part.split('/');
    const step = stepStr ? Number(stepStr) : 1;
    if (!Number.isInteger(step) || step < 1) throw new Error(`非法步长: ${part}`);
    let start: number, end: number;
    if (base === '*') { start = min; end = max; }
    else if (base.includes('-')) {
      const [a, b] = base.split('-').map(Number);
      start = a; end = b;
    } else {
      start = Number(base); end = stepStr ? max : start;
    }
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < min || end > max || start > end) {
      throw new Error(`非法 cron 段: ${field}`);
    }
    for (let v = start; v <= end; v += step) out.add(v);
  }
  return [...out].sort((a, b) => a - b);
}

export function parseCron(expr: string): { minute: number[]; hour: number[]; dom: number[]; mon: number[]; dow: number[] } {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) throw new Error('cron 必须为 5 段: min hour dom mon dow');
  return {
    minute: parseField(parts[0], 0, 59),
    hour: parseField(parts[1], 0, 23),
    dom: parseField(parts[2], 1, 31),
    mon: parseField(parts[3], 1, 12),
    dow: parseField(parts[4], 0, 6), // 0=周日
  };
}

/** 取某时区下的本地时间分量。formatter 复用，避免逐分钟扫描时反复构造。 */
const zoneFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
});
function zonedParts(d: Date): { year: number; mon: number; day: number; hour: number; minute: number; dow: number } {
  const p = Object.fromEntries(zoneFormatter.formatToParts(d).map((x) => [x.type, x.value]));
  const dowMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: Number(p.year), mon: Number(p.month), day: Number(p.day),
    hour: Number(p.hour), minute: Number(p.minute), dow: dowMap[p.weekday] ?? 0,
  };
}

/** 计算从 after 之后的下一次执行时间（本地时区，分钟精度）。 */
export function nextRun(expr: string, after: Date = new Date()): Date {
  const c = parseCron(expr);
  // 从下一分钟开始逐分钟扫描，最多扫 2 年（覆盖 2 月 29 等稀疏场景）
  const cursor = new Date(Math.floor(after.getTime() / 60000) * 60000 + 60000);
  const limit = new Date(cursor.getTime() + 2 * 366 * 24 * 60 * 60000);
  while (cursor < limit) {
    const p = zonedParts(cursor);
    // 日期或小时不匹配 → 跳到下一小时起点（绝对时间加一小时、分钟归零），
    // 避免逐分钟空转（稀疏 cron 关键优化），且不会跳过任何整点分钟。
    if (!c.mon.includes(p.mon) || !c.dow.includes(p.dow) || !c.dom.includes(p.day) || !c.hour.includes(p.hour)) {
      cursor.setMinutes(0, 0, 0);
      cursor.setTime(cursor.getTime() + 60 * 60 * 1000);
      continue;
    }
    if (!c.minute.includes(p.minute)) {
      cursor.setMinutes(cursor.getMinutes() + 1, 0, 0);
      continue;
    }
    return new Date(cursor);
  }
  throw new Error(`cron 表达式 ${expr} 在两年内无匹配时间`);
}

export function createJob(name: string, flowId: string, cron: string): ScheduledJob {
  const parsed = parseCron(cron); // 校验
  void parsed;
  const id = randomUUID();
  const at = now();
  const next = nextRun(cron).toISOString();
  db.prepare(
    `INSERT INTO scheduled_jobs (id, name, flow_id, cron, enabled, timezone, next_run_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)`,
  ).run(id, name, flowId, cron, TZ, next, at, at);
  appendEvent(id, 'run/start', { kind: 'scheduled-job-created', name, cron, nextRunAt: next });
  return getJob(id)!;
}

export function getJob(id: string): ScheduledJob | null {
  const row = db.prepare('SELECT * FROM scheduled_jobs WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? rowToJob(row) : null;
}

export function listJobs(): ScheduledJob[] {
  const rows = db.prepare('SELECT * FROM scheduled_jobs ORDER BY next_run_at ASC').all() as Record<string, unknown>[];
  return rows.map(rowToJob);
}

export function setEnabled(id: string, enabled: boolean): ScheduledJob | null {
  const job = getJob(id);
  if (!job) return null;
  const next = enabled ? nextRun(job.cron).toISOString() : null;
  db.prepare('UPDATE scheduled_jobs SET enabled = ?, next_run_at = ?, updated_at = ? WHERE id = ?')
    .run(enabled ? 1 : 0, next, now(), id);
  appendEvent(id, 'run/start', { kind: 'scheduled-job-toggled', enabled, nextRunAt: next });
  return getJob(id);
}

export function deleteJob(id: string): boolean {
  return db.prepare('DELETE FROM scheduled_jobs WHERE id = ?').run(id).changes > 0;
}

/** 一次 tick：扫描到期任务，入队并推进下次执行时间。 */
export async function tick(): Promise<number> {
  if (!cfg.scheduler?.enabled) return 0;
  const due = db.prepare(
    'SELECT * FROM scheduled_jobs WHERE enabled = 1 AND next_run_at <= ?',
  ).all(now()) as Record<string, unknown>[];
  let fired = 0;
  for (const row of due) {
    const job = rowToJob(row);
    try {
      enqueue('flow-run', job.flowId, { scheduledJobId: job.id, name: job.name }, { priority: 1 });
      const next = nextRun(job.cron).toISOString();
      db.prepare('UPDATE scheduled_jobs SET last_run_at = ?, next_run_at = ?, updated_at = ? WHERE id = ?')
        .run(now(), next, now(), job.id);
      appendEvent(job.id, 'run/end', { kind: 'scheduled-job-fired', nextRunAt: next });
      fired++;
    } catch (e) {
      appendEvent(job.id, 'run/error', { kind: 'scheduled-job-error', message: (e as Error).message.slice(0, 500) });
    }
  }
  return fired;
}

let timer: ReturnType<typeof setInterval> | null = null;
export function startTimerScheduler(): void {
  if (timer || !cfg.scheduler?.enabled) return;
  timer = setInterval(() => { void tick(); }, TICK_MS);
  timer.unref?.();
  console.log('[timer] scheduler started');
}
export function stopTimerScheduler(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
