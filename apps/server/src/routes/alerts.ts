import { Router } from 'express';
import { listRules, getRule, createRule, updateRule, deleteRule, listAlerts, type RuleInput } from '../alerts/store.js';
import { evaluateAlerts } from '../alerts/evaluator.js';

export const alertsRouter = Router();

alertsRouter.get('/rules', (_req, res) => {
  res.json({ rules: listRules() });
});

alertsRouter.get('/rules/:id', (req, res) => {
  const rule = getRule(req.params.id);
  if (!rule) return res.status(404).json({ error: '规则不存在' });
  res.json(rule);
});

alertsRouter.post('/rules', (req, res) => {
  try {
    res.status(201).json(createRule(req.body as RuleInput));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

alertsRouter.patch('/rules/:id', (req, res) => {
  const rule = updateRule(req.params.id, req.body as Partial<RuleInput>);
  if (!rule) return res.status(404).json({ error: '规则不存在' });
  res.json(rule);
});

alertsRouter.delete('/rules/:id', (req, res) => {
  res.json({ deleted: deleteRule(req.params.id) });
});

alertsRouter.get('/events', (req, res) => {
  const limit = Math.min(Number(req.query.limit ?? 50), 200);
  res.json({ alerts: listAlerts(limit) });
});

/** 手动触发一次评估（便于验证）。 */
alertsRouter.post('/evaluate', async (_req, res) => {
  res.json(await evaluateAlerts());
});
