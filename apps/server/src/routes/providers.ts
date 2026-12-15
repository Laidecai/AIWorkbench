import { Router } from 'express';
import { loadProviders } from '../providers/index.js';

export const providersRouter = Router();

providersRouter.get('/', (_req, res) => {
  const providers = loadProviders();
  res.json({
    total: providers.length,
    ready: providers.filter((p) => p.enabled && p.hasKey).length,
    providers,
  });
});
