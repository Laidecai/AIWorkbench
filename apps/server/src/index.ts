import cors from 'cors';
import express from 'express';
import { loadAppConfig } from './config.js';
import { db } from './db.js';
import { healthRouter } from './routes/health.js';
import { providersRouter } from './routes/providers.js';
import { chatRouter } from './routes/chat.js';
import { sessionsRouter } from './routes/sessions.js';
import { harnessRouter } from './routes/harness.js';
import { orchestrationRouter } from './routes/orchestration.js';
import { flowsRouter } from './routes/flows.js';
import { jobsRouter } from './routes/jobs.js';
import { schedulerRouter } from './routes/scheduler.js';
import { filesRouter } from './routes/files.js';
import { mcpRouter } from './routes/mcp.js';
import { alertsRouter } from './routes/alerts.js';
import { metricsRouter } from './routes/metrics.js';
import { keysRouter } from './routes/keys.js';
import { hostInboxRouter } from './routes/host-inbox.js';
import { startAlertEvaluator } from './alerts/evaluator.js';
import { startQueueWorker } from './scheduler/queue.js';
import { startTimerScheduler } from './scheduler/timer.js';
import { isMockMode } from './providers/chat.js';

const cfg = loadAppConfig();

// 启动时打开数据库，确保表结构就绪。
void db;

const app = express();
app.use(cors({ origin: cfg.server.corsOrigins }));
app.use(express.json({ limit: '2mb' }));

app.use('/api/health', healthRouter);
app.use('/api/providers', providersRouter);
app.use('/api/chat', chatRouter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/harness', harnessRouter);
app.use('/api/orchestration', orchestrationRouter);
app.use('/api/flows', flowsRouter);
app.use('/api/jobs', jobsRouter);
app.use('/api/scheduler', schedulerRouter);
app.use('/api/files', filesRouter);
app.use('/api/mcp', mcpRouter);
app.use('/api/alerts', alertsRouter);
app.use('/api/metrics', metricsRouter);
app.use('/api/keys', keysRouter);
app.use('/api/host-inbox', hostInboxRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Not Found' });
});

app.listen(cfg.server.port, cfg.server.host, () => {
  console.log(`AI Workbench API: http://${cfg.server.host}:${cfg.server.port}`);
  if (isMockMode()) console.log('[MOCK] AIWB_MOCK=1，chat 使用假响应，不发起真实 API 调用');
  startQueueWorker();
  startTimerScheduler();
  startAlertEvaluator();
});
