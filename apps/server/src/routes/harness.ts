import { Router } from 'express';
import { discoverHarnesses, discoverySummary } from '../harness/discovery.js';

export const harnessRouter = Router();

/** 已发现的 agent harness 清单（脱敏，仅状态与能力）。 */
harnessRouter.get('/', (_req, res) => {
  const harnesses = discoverHarnesses();
  res.json({ ...discoverySummary(), harnesses });
});

harnessRouter.get('/summary', (_req, res) => {
  res.json(discoverySummary());
});
