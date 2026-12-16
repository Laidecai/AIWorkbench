import { Router } from 'express';
import { overview, daily } from '../metrics/aggregate.js';

export const metricsRouter = Router();

metricsRouter.get('/overview', (_req, res) => {
  res.json(overview());
});

metricsRouter.get('/daily', (req, res) => {
  const days = Number(req.query.days ?? 7);
  res.json({ days, points: daily(days) });
});
