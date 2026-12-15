import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import type { SessionInfo, UsageSummaryRow } from '@ai-workbench/shared';
import { db } from '../db.js';
import { getRunEvents, projectMessages } from '../events.js';

export const sessionsRouter = Router();

sessionsRouter.get('/', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT s.id, s.title, s.created_at, s.updated_at,
              (SELECT COUNT(*) FROM run_events e WHERE e.run_id = s.id AND e.event_type = 'llm/result') AS message_count
       FROM sessions s ORDER BY s.updated_at DESC`,
    )
    .all() as Array<{
    id: string;
    title: string;
    created_at: string;
    updated_at: string;
    message_count: number;
  }>;
  const sessions: SessionInfo[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    messageCount: r.message_count,
  }));
  res.json({ total: sessions.length, sessions });
});

sessionsRouter.post('/', (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title : '';
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare('INSERT INTO sessions (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)').run(
    id,
    title,
    now,
    now,
  );
  res.status(201).json({ id, title, createdAt: now, updatedAt: now, messageCount: 0 });
});

/** 费用/用量统计：按 provider+model 聚合，known 标记价格是否已确认。 */
sessionsRouter.get('/usage/summary', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT provider_id, model, COUNT(*) AS runs,
              SUM(prompt_tokens) AS prompt_tokens,
              SUM(completion_tokens) AS completion_tokens,
              SUM(cost_estimate) AS cost_estimate
       FROM usage_records GROUP BY provider_id, model ORDER BY cost_estimate DESC`,
    )
    .all() as Array<{
    provider_id: string;
    model: string;
    runs: number;
    prompt_tokens: number;
    completion_tokens: number;
    cost_estimate: number;
  }>;
  const summary: UsageSummaryRow[] = rows.map((r) => ({
    providerId: r.provider_id,
    model: r.model,
    runs: r.runs,
    promptTokens: r.prompt_tokens,
    completionTokens: r.completion_tokens,
    costEstimate: r.cost_estimate,
    known: r.cost_estimate > 0,
  }));
  res.json({ totalRuns: rows.reduce((n, r) => n + r.runs, 0), rows: summary });
});

/** 会话回放：返回完整追加式事件流，供审计/调试。 */
sessionsRouter.get('/:id/events', (req, res) => {
  const events = getRunEvents(req.params.id);
  res.json({ sessionId: req.params.id, count: events.length, events });
});

sessionsRouter.get('/:id/messages', (req, res) => {
  res.json({ sessionId: req.params.id, messages: projectMessages(req.params.id) });
});
