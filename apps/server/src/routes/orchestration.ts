import { Router } from 'express';
import { createRun, createTask, startWorker, getRun } from '../orchestrator/index.js';
import { getRunEvents } from '../events.js';
import { db } from '../db.js';

export const orchestrationRouter = Router();

/** 最近 Run 列表（工作台启动时恢复现场）。 */
orchestrationRouter.get('/runs', (_req, res) => {
  const rows = db
    .prepare('SELECT id, objective, status, created_at FROM orchestration_runs ORDER BY updated_at DESC LIMIT 20')
    .all() as Array<{ id: string; objective: string; status: string; created_at: string }>;
  res.json({
    total: rows.length,
    runs: rows.map((r) => ({ id: r.id, objective: r.objective, status: r.status, createdAt: r.created_at })),
  });
});

/** 创建编排 Run（一次多智能体任务）。 */
orchestrationRouter.post('/runs', (req, res) => {
  const objective = typeof req.body?.objective === 'string' ? req.body.objective.trim() : '';
  if (!objective) {
    res.status(400).json({ error: 'objective 为必填项' });
    return;
  }
  res.status(201).json(createRun(objective));
});

/** 为 Run 添加一个任务。 */
orchestrationRouter.post('/runs/:id/tasks', (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const spec = typeof req.body?.spec === 'string' ? req.body.spec.trim() : '';
  const depends = Array.isArray(req.body?.depends) ? req.body.depends.filter((d: unknown) => typeof d === 'string') : [];
  if (!title || !spec) {
    res.status(400).json({ error: 'title 与 spec 为必填项' });
    return;
  }
  res.status(201).json(createTask(req.params.id, title, spec, depends));
});

/** 为一个任务启动 worker（并行能力由调用方多次触发不同 task/harness 实现）。 */
orchestrationRouter.post('/runs/:id/tasks/:taskId/workers', (req, res) => {
  const harnessId = typeof req.body?.harnessId === 'string' ? req.body.harnessId : '';
  if (!harnessId) {
    res.status(400).json({ error: 'harnessId 为必填项' });
    return;
  }
  const result = startWorker(req.params.id, req.params.taskId, harnessId);
  if (!result.accepted) {
    res.status(409).json({ error: result.reason });
    return;
  }
  res.status(201).json(result.worker);
});

/** 查看 Run 全景（tasks + workers）。 */
orchestrationRouter.get('/runs/:id', (req, res) => {
  const state = getRun(req.params.id);
  if (!state) {
    res.status(404).json({ error: 'run 不存在' });
    return;
  }
  res.json(state);
});

/** Run 事件回放（追加式）：run 级事件 + 该 run 下所有 worker 的事件。 */
orchestrationRouter.get('/runs/:id/events', (req, res) => {
  const state = getRun(req.params.id);
  if (!state) {
    res.status(404).json({ error: 'run 不存在' });
    return;
  }
  const runEvents = getRunEvents(req.params.id);
  // Worker 事件以其 worker.id 作为事件流 run_id，按 worker 列表逐个回放。
  const workerEvents = state.workers.flatMap((w) => getRunEvents(w.id));
  res.json({
    runId: req.params.id,
    count: runEvents.length + workerEvents.length,
    events: runEvents,
    workerEvents,
  });
});
