import { Router } from 'express';
import {
  listPendingTasks, getHostTask, completeHostTask, removeHostTask,
} from '../orchestrator/host-inbox.js';
import { finishWorker } from '../orchestrator/index.js';

export const hostInboxRouter = Router();

/** 宿主 agent 领取待处理任务列表。 */
hostInboxRouter.get('/', (_req, res) => {
  res.json({ tasks: listPendingTasks() });
});

hostInboxRouter.get('/:id', (req, res) => {
  const task = getHostTask(req.params.id);
  if (!task) return res.status(404).json({ error: '信箱任务不存在' });
  res.json(task);
});

/**
 * 宿主写回处理结果：更新信箱文件 + 完成对应 worker（状态/事件）。
 * body: { result: string, status?: 'done' | 'failed' }
 */
hostInboxRouter.post('/:id/result', (req, res) => {
  const task = getHostTask(req.params.id);
  if (!task) return res.status(404).json({ error: '信箱任务不存在' });
  const result = typeof req.body?.result === 'string' ? req.body.result : '';
  if (!result.trim()) return res.status(400).json({ error: 'result 为必填项' });
  const status = req.body?.status === 'failed' ? 'failed' : 'done';

  const updated = completeHostTask(req.params.id, result, status);
  if (!updated) return res.status(404).json({ error: '信箱任务更新失败' });

  // 让编排层的 worker/task 真正完成，并把宿主回复写入事件流
  finishWorker(task.workerId, task.runId, task.taskId, result, status === 'failed' ? 1 : 0);
  res.json(updated);
});

/** 清理已完成信箱任务。 */
hostInboxRouter.delete('/:id', (req, res) => {
  res.json({ deleted: removeHostTask(req.params.id) });
});
