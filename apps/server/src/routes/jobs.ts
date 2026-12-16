import { Router } from 'express';
import { enqueue, getJob, listJobs, queueStats, tick } from '../scheduler/queue.js';
import { getRunEvents } from '../events.js';

export const jobsRouter = Router();

/** 提交任务到队列。 */
jobsRouter.post('/', (req, res) => {
  const kind = typeof req.body?.kind === 'string' ? req.body.kind : '';
  const refId = typeof req.body?.refId === 'string' ? req.body.refId : '';
  if (!kind || !refId) return res.status(400).json({ error: 'kind 与 refId 为必填项' });
  const payload = (req.body?.payload && typeof req.body.payload === 'object') ? req.body.payload : {};
  const job = enqueue(kind, refId, payload, {
    priority: Number(req.body?.priority ?? 0),
    maxAttempts: Number(req.body?.maxAttempts ?? 3),
    retryDelayMs: Number(req.body?.retryDelayMs ?? 1000),
  });
  res.status(201).json(job);
});

/** 队列统计。 */
jobsRouter.get('/stats', (_req, res) => {
  res.json(queueStats());
});

/** 手动触发一次 tick（便于验证与运维）。 */
jobsRouter.post('/tick', async (_req, res) => {
  await tick();
  res.json({ ok: true });
});

jobsRouter.get('/', (req, res) => {
  const limit = Math.min(Number(req.query.limit ?? 50), 200);
  res.json({ jobs: listJobs(limit), stats: queueStats() });
});

jobsRouter.get('/:id', (req, res) => {
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'job 不存在' });
  res.json({ ...job, events: getRunEvents(job.id) });
});
