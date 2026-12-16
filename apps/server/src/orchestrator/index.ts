/**
 * 并行编排器（借鉴 Orca / T3 Code 的 Run/Task/Worker 模型）。
 * - 命令写入意图（orchestration_* 表），事件追加到 run_events（唯一真相源）
 * - 每个 Worker 绑定一个 harness 与一个独立 worktree，互不污染
 * - 副作用（真实 CLI 启动）在意图提交后执行，mock 模式不产生任何外部进程
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import type { Capability, DiscoveredHarness } from '../harness/discovery.js';
import { discoverHarnesses } from '../harness/discovery.js';
import { db } from '../db.js';
import { appendEvent } from '../events.js';
import { enqueueHostTask } from './host-inbox.js';
import { isMockMode, chatOnce } from '../providers/chat.js';
import { loadProviders, ROOT } from '../config.js';

export interface RunInfo {
  id: string;
  objective: string;
  status: string;
  createdAt: string;
}

export interface TaskInfo {
  id: string;
  runId: string;
  title: string;
  spec: string;
  status: string;
  depends: string[];
}

export interface WorkerInfo {
  id: string;
  runId: string;
  taskId: string;
  harnessId: string;
  worktreePath: string | null;
  branch: string | null;
  status: string;
  mock: boolean;
}

export interface StartWorkerResult {
  worker: WorkerInfo;
  accepted: boolean;
  reason?: string;
}

function now(): string {
  return new Date().toISOString();
}

export function createRun(objective: string): RunInfo {
  const id = randomUUID();
  const at = now();
  db.prepare(
    'INSERT INTO orchestration_runs (id, objective, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  ).run(id, objective, 'active', at, at);
  appendEvent(id, 'run/start', { objective, kind: 'orchestration' });
  return { id, objective, status: 'active', createdAt: at };
}

export function createTask(
  runId: string,
  title: string,
  spec: string,
  depends: string[] = [],
): TaskInfo {
  const id = randomUUID();
  const at = now();
  db.prepare(
    `INSERT INTO orchestration_tasks (id, run_id, title, spec, status, depends_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, runId, title, spec, 'pending', JSON.stringify(depends), at, at);
  appendEvent(runId, 'node/start', { taskId: id, title, kind: 'task-created', depends });
  return { id, runId, title, spec, status: 'pending', depends };
}

/** 为 worker 准备隔离目录。mock 用普通空目录；真实模式尝试 git worktree。 */
function prepareWorktree(workerId: string, taskId: string): { path: string; branch: string } {
  const base = join(ROOT, 'data', 'worktrees');
  mkdirSync(base, { recursive: true });
  const path = join(base, workerId);
  const branch = `worker/${taskId.slice(0, 8)}`;
  const isGitRepo = existsSync(join(ROOT, '.git'));
  if (isGitRepo && !isMockMode()) {
    // 真实模式：在宿主仓库建 worktree；失败时降级为空目录，不让编排中断。
    const r = spawnSync('git', ['worktree', 'add', '-b', branch, path], {
      cwd: ROOT,
      windowsHide: true,
    });
    if (r.status === 0) return { path, branch };
  }
  mkdirSync(path, { recursive: true });
  return { path, branch };
}

export function startWorker(runId: string, taskId: string, harnessId: string): StartWorkerResult {
  const harnesses = discoverHarnesses();
  const harness = harnesses.find((h) => h.id === harnessId);
  const task = db
    .prepare('SELECT id, run_id, title, spec, status FROM orchestration_tasks WHERE id = ? AND run_id = ?')
    .get(taskId, runId) as
    | { id: string; run_id: string; title: string; spec: string; status: string }
    | undefined;

  if (!task) {
    return { worker: null as unknown as WorkerInfo, accepted: false, reason: 'task 不存在或不属于该 run' };
  }
  if (!harness) {
    return { worker: null as unknown as WorkerInfo, accepted: false, reason: 'harness 未发现' };
  }
  if (harness.status !== 'ready' || !['api', 'cli', 'host'].includes(harness.driver)) {
    return {
      worker: null as unknown as WorkerInfo,
      accepted: false,
      reason: `harness ${harness.id} 不可驱动（status=${harness.status}, driver=${harness.driver}）`,
    };
  }
  const required: Capability[] = ['chat'];
  if (!required.every((c) => harness.capabilities.includes(c))) {
    return { worker: null as unknown as WorkerInfo, accepted: false, reason: 'harness 缺少 chat 能力' };
  }

  const id = randomUUID();
  const at = now();
  const mock = isMockMode();
  const wt = prepareWorktree(id, taskId);

  db.prepare(
    `INSERT INTO orchestration_workers
      (id, run_id, task_id, harness_id, worktree_path, branch, status, mock, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, runId, taskId, harnessId, wt.path, wt.branch, 'starting', mock ? 1 : 0, at, at);
  db.prepare("UPDATE orchestration_tasks SET status = 'dispatched', updated_at = ? WHERE id = ?").run(at, taskId);

  appendEvent(id, 'node/start', {
    kind: 'worker-start',
    runId,
    taskId,
    harnessId,
    worktree: wt.path,
    branch: wt.branch,
    mock,
    taskSpec: task.spec,
  });

  const worker: WorkerInfo = {
    id,
    runId,
    taskId,
    harnessId,
    worktreePath: wt.path,
    branch: wt.branch,
    status: 'starting',
    mock,
  };

  if (mock) {
    // mock 执行：立即产出可预测结果并写入事件，不启动任何进程。
    finishWorker(id, runId, taskId, `[mock] ${harnessId} 完成任务「${task.title}」`, 0);
    worker.status = 'completed';
  } else if (harness.driver === 'cli') {
    launchCliWorker(worker, harness, task.spec);
  } else if (harness.driver === 'api') {
    // api 驱动：真正调用 provider 网关，回复文本/用量写入 worker 事件，可回放可审计。
    launchApiWorker(worker, harness, task.title, task.spec);
  } else if (harness.driver === 'host') {
    // host 驱动：把任务投递到宿主信箱，worker 保持 starting 等待当前 WorkBuddy 会话领取处理。
    launchHostWorker(worker, task.title, task.spec);
  } else {
    // none/unconfirmed：只登记，不假完成——保留 starting 并说明原因，避免误导。
    appendEvent(id, 'run/error', {
      kind: 'worker-unsupported', runId, taskId, harnessId, driver: harness.driver,
      message: `harness ${harnessId} 的驱动类型 ${harness.driver} 暂不可执行`,
    });
    worker.status = 'starting';
    db.prepare('UPDATE orchestration_workers SET status=?, updated_at=? WHERE id=?')
      .run('starting', now(), id);
  }

  return { worker, accepted: true };
}

export function finishWorker(id: string, runId: string, taskId: string, output: string, code: number): void {
  const at = now();
  const status = code === 0 ? 'completed' : 'failed';
  db.prepare('UPDATE orchestration_workers SET status = ?, updated_at = ? WHERE id = ?').run(status, at, id);
  db.prepare('UPDATE orchestration_tasks SET status = ?, updated_at = ? WHERE id = ?').run(status, at, taskId);
  appendEvent(id, code === 0 ? 'llm/result' : 'run/error', {
    kind: 'worker-result',
    runId,
    taskId,
    output,
    exitCode: code,
  });
}

/**
 * 真实 API worker：通过 provider 网关调用 LLM，回复文本/用量/费用写入 worker 事件。
 * harness.providerRef 指向 provider id；不在此处读密钥，chatOnce 从 process.env 读取。
 * 失败时写脱敏错误并标记 failed，绝不假完成。
 */
function launchApiWorker(
  worker: WorkerInfo,
  harness: DiscoveredHarness,
  taskTitle: string,
  taskSpec: string,
): void {
  const providerId = harness.providerRef;
  if (!providerId) {
    finishWorker(worker.id, worker.runId, worker.taskId, `harness ${harness.id} 未配置 providerRef`, 1);
    return;
  }
  const provider = loadProviders().find((p) => p.id === providerId);
  if (!provider) {
    finishWorker(worker.id, worker.runId, worker.taskId, `provider ${providerId} 不存在`, 1);
    return;
  }

  appendEvent(worker.id, 'node/start', {
    kind: 'worker-api-call', runId: worker.runId, taskId: worker.taskId,
    harnessId: harness.id, providerId, model: provider.defaultModel,
  });

  // 构造 user prompt：任务标题 + 规格，让真实模型有明确输入
  const prompt = `任务：${taskTitle}\n\n要求：${taskSpec}`;
  void chatOnce(provider, {
    sessionId: worker.id,
    providerId,
    messages: [{ role: 'user', content: prompt }],
  }).then((resp) => {
    // 用量记录（与 chat 路由一致）
    db.prepare(
      `INSERT INTO usage_records
        (run_id, provider_id, model, prompt_tokens, completion_tokens, cost_estimate, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      resp.runId, resp.providerId, resp.model,
      resp.usage.promptTokens, resp.usage.completionTokens,
      resp.cost.known ? resp.cost.amount : 0, resp.createdAt,
    );
    // 真实回复写入事件（不含密钥）；finishWorker 负责状态 + worker-result 事件
    appendEvent(worker.id, 'llm/result', {
      kind: 'worker-api-result', runId: worker.runId, taskId: worker.taskId,
      providerId, model: resp.model, text: resp.text,
      usage: resp.usage, cost: resp.cost, mock: resp.mock,
    });
    finishWorker(worker.id, worker.runId, worker.taskId, resp.text, 0);
  }).catch((e: Error) => {
    // chatOnce 的错误已脱敏（不含密钥），直接写入
    appendEvent(worker.id, 'run/error', {
      kind: 'worker-api-error', runId: worker.runId, taskId: worker.taskId,
      providerId, message: e.message.slice(0, 300),
    });
    finishWorker(worker.id, worker.runId, worker.taskId, `调用失败：${e.message.slice(0, 200)}`, 1);
  });
}

/**
 * host worker：把任务投递到本地信箱，等待当前 WorkBuddy 会话（宿主 agent）领取处理。
 * worker 保持 starting；宿主写回结果后才由 API 调 finishWorker 置为 completed。
 * 这样工作台不假设宿主内部如何执行，只提供信箱 seam。
 */
function launchHostWorker(
  worker: WorkerInfo,
  taskTitle: string,
  taskSpec: string,
): void {
  enqueueHostTask({
    workerId: worker.id,
    runId: worker.runId,
    taskId: worker.taskId,
    title: taskTitle,
    spec: taskSpec,
    harnessId: worker.harnessId,
  });
  appendEvent(worker.id, 'node/start', {
    kind: 'worker-host-queued', runId: worker.runId, taskId: worker.taskId,
    harnessId: worker.harnessId,
    message: '任务已投递到宿主信箱，等待 WorkBuddy 会话领取处理',
  });
}

/**
 * 真实 CLI worker：spawn 官方 harness，cwd 为独立 worktree，输出写入事件。
 * 命令与 prompt 参数来自 harness 配置（executable / cliPromptArg），不再硬编码厂商。
 * 这正是 Orca / T3 Code 的 seam：新增 agent 只加配置，不改编排代码。
 */
function launchCliWorker(worker: WorkerInfo, harness: DiscoveredHarness, spec: string): void {
  const cmd = harness.executable ?? '';
  if (!cmd || !worker.worktreePath) {
    finishWorker(worker.id, worker.runId, worker.taskId, `未找到 ${harness.id} 的可执行入口`, 1);
    return;
  }
  const promptArg = harness.cliPromptArg ?? '-p';
  // 只传 prompt，不传任何密钥；CLI 自己读宿主登录态（OAuth / 设备码 / Coding Plan 缓存）。
  const child = spawn(cmd, [promptArg, spec], {
    cwd: worker.worktreePath,
    env: process.env,
    windowsHide: true,
  });
  let buf = '';
  child.stdout?.on('data', (d: Buffer) => {
    buf += d.toString();
    appendEvent(worker.id, 'llm/chunk', { kind: 'worker-stdout', chunk: d.toString().slice(0, 2000) });
  });
  child.stderr?.on('data', (d: Buffer) => {
    appendEvent(worker.id, 'llm/chunk', { kind: 'worker-stderr', chunk: d.toString().slice(0, 2000) });
  });
  child.on('error', (err) => {
    finishWorker(worker.id, worker.runId, worker.taskId, `启动失败: ${err.message}`, 1);
  });
  child.on('close', (code) => {
    finishWorker(worker.id, worker.runId, worker.taskId, buf.slice(-4000), code ?? 1);
  });
}

export function getRun(runId: string) {
  const run = db
    .prepare('SELECT id, objective, status, created_at FROM orchestration_runs WHERE id = ?')
    .get(runId) as { id: string; objective: string; status: string; created_at: string } | undefined;
  if (!run) return null;
  const tasks = db
    .prepare('SELECT id, run_id, title, spec, status, depends_json FROM orchestration_tasks WHERE run_id = ? ORDER BY created_at')
    .all(runId) as Array<{
    id: string;
    run_id: string;
    title: string;
    spec: string;
    status: string;
    depends_json: string;
  }>;
  const workers = db
    .prepare('SELECT id, task_id, harness_id, worktree_path, status, mock FROM orchestration_workers WHERE run_id = ? ORDER BY created_at')
    .all(runId) as Array<{
    id: string;
    task_id: string;
    harness_id: string;
    worktree_path: string | null;
    status: string;
    mock: number;
  }>;
  return {
    run: { id: run.id, objective: run.objective, status: run.status, createdAt: run.created_at } as RunInfo,
    tasks: tasks.map(
      (t) => ({ id: t.id, runId: t.run_id, title: t.title, spec: t.spec, status: t.status, depends: JSON.parse(t.depends_json) }) as TaskInfo,
    ),
    workers: workers.map(
      (w) => ({
        id: w.id,
        runId,
        taskId: w.task_id,
        harnessId: w.harness_id,
        worktreePath: w.worktree_path,
        branch: null,
        status: w.status,
        mock: Boolean(w.mock),
      }) as WorkerInfo,
    ),
  };
}
