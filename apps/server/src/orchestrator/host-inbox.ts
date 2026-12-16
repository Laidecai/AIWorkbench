/**
 * 宿主信箱桥：host 驱动的 worker 把任务投递到本地信箱文件，
 * 由当前 WorkBuddy 会话（宿主 agent）领取、处理并写回结果。
 *
 * 设计：
 * - 信箱文件放 data/host-inbox/<workerId>.json（gitignore 的 data/ 下，不入库）
 * - 状态：queued → done / failed；处理完成写回 result 文本
 * - 工作台只负责投递与读回，不假设宿主内部如何执行（seam）
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../config.js';

const INBOX_DIR = join(ROOT, 'data', 'host-inbox');

export interface HostTask {
  workerId: string;
  runId: string;
  taskId: string;
  title: string;
  spec: string;
  harnessId: string;
  status: 'queued' | 'done' | 'failed';
  createdAt: string;
  result?: string;
  error?: string;
  finishedAt?: string;
}

function ensureDir(): void {
  if (!existsSync(INBOX_DIR)) mkdirSync(INBOX_DIR, { recursive: true });
}

function taskPath(workerId: string): string {
  return join(INBOX_DIR, `${workerId}.json`);
}

/** 投递任务到信箱。 */
export function enqueueHostTask(task: Omit<HostTask, 'status' | 'createdAt'>): HostTask {
  ensureDir();
  const stored: HostTask = { ...task, status: 'queued', createdAt: new Date().toISOString() };
  writeFileSync(taskPath(task.workerId), JSON.stringify(stored, null, 2), 'utf8');
  return stored;
}

/** 列出待处理任务（queued）。 */
export function listPendingTasks(): HostTask[] {
  ensureDir();
  return readdirSync(INBOX_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try { return JSON.parse(readFileSync(join(INBOX_DIR, f), 'utf8')) as HostTask; }
      catch { return null; }
    })
    .filter((t): t is HostTask => t !== null && t.status === 'queued')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** 读取单个任务。 */
export function getHostTask(workerId: string): HostTask | null {
  const p = taskPath(workerId);
  if (!existsSync(p)) return null;
  try { return JSON.parse(readFileSync(p, 'utf8')) as HostTask; }
  catch { return null; }
}

/** 宿主写回结果：更新信箱文件为 done/failed，返回更新后的任务。 */
export function completeHostTask(
  workerId: string,
  result: string,
  status: 'done' | 'failed' = 'done',
): HostTask | null {
  const task = getHostTask(workerId);
  if (!task) return null;
  const updated: HostTask = {
    ...task, status, result, finishedAt: new Date().toISOString(),
  };
  writeFileSync(taskPath(workerId), JSON.stringify(updated, null, 2), 'utf8');
  return updated;
}

/** 删除信箱任务（清理已完成）。 */
export function removeHostTask(workerId: string): boolean {
  const p = taskPath(workerId);
  if (!existsSync(p)) return false;
  unlinkSync(p);
  return true;
}
