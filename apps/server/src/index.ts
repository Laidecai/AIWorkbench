import cors from 'cors';
import express from 'express';
import { loadAppConfig } from './config.js';
import { db } from './db.js';
import { healthRouter } from './routes/health.js';
import { providersRouter } from './routes/providers.js';

const cfg = loadAppConfig();

// 启动时打开数据库，确保表结构就绪。
void db;

const app = express();
app.use(cors({ origin: cfg.server.corsOrigins }));
app.use(express.json({ limit: '2mb' }));

app.use('/api/health', healthRouter);
app.use('/api/providers', providersRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Not Found' });
});

app.listen(cfg.server.port, cfg.server.host, () => {
  console.log(`AI Workbench API: http://${cfg.server.host}:${cfg.server.port}`);
});
