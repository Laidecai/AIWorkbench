import { Router } from 'express';
import { db } from '../db.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const row = db.prepare('SELECT COUNT(*) AS n FROM run_events').get() as { n: number };
  res.json({
    ok: true,
    service: 'ai-workbench',
    version: '0.1.0',
    storedEvents: row.n,
    time: new Date().toISOString(),
  });
});
