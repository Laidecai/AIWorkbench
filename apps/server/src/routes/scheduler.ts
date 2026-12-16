import { Router } from 'express';
import {
  createJob, getJob, listJobs, setEnabled, deleteJob, tick, parseCron, nextRun,
} from '../scheduler/timer.js';
import { getRunEvents } from '../events.js';

export const schedulerRouter = Router();

schedulerRouter.get('/', (_req, res) => {
  res.json({ jobs: listJobs() });
});

/** 校验 cron 表达式并预览下次执行时间（不创建）。 */
schedulerRouter.post('/preview', (req, res) => {
  const cron = typeof req.body?.cron === 'string' ? req.body.cron : '';
  try {
    parseCron(cron);
    res.json({ cron, nextRunAt: nextRun(cron).toISOString() });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

schedulerRouter.post('/', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const flowId = typeof req.body?.flowId === 'string' ? req.body.flowId : '';
  const cron = typeof req.body?.cron === 'string' ? req.body.cron : '';
  if (!name || !flowId || !cron) return res.status(400).json({ error: 'name / flowId / cron 为必填项' });
  try {
    res.status(201).json(createJob(name, flowId, cron));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

schedulerRouter.post('/:id/toggle', (req, res) => {
  const enabled = Boolean(req.body?.enabled);
  const job = setEnabled(req.params.id, enabled);
  if (!job) return res.status(404).json({ error: '定时任务不存在' });
  res.json(job);
});

schedulerRouter.delete('/:id', (req, res) => {
  res.json({ deleted: deleteJob(req.params.id) });
});

schedulerRouter.get('/:id', (req, res) => {
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ error: '定时任务不存在' });
  res.json({ ...job, events: getRunEvents(job.id) });
});

/** 手动触发一次扫描（便于验证）。 */
schedulerRouter.post('/tick', async (_req, res) => {
  const fired = await tick();
  res.json({ fired });
});
