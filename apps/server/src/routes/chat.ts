import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import type { ChatRequest, ChatResponse } from '@ai-workbench/shared';
import { loadProviders } from '../config.js';
import { chatOnce } from '../providers/chat.js';
import { appendEvent, projectMessages } from '../events.js';
import { db } from '../db.js';

export const chatRouter = Router();

function ensureSession(sessionId: string): void {
  const now = new Date().toISOString();
  db.prepare(
    'INSERT OR IGNORE INTO sessions (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)',
  ).run(sessionId, '', now, now);
}

function recordUsage(resp: ChatResponse): void {
  db.prepare(
    `INSERT INTO usage_records
      (run_id, provider_id, model, prompt_tokens, completion_tokens, cost_estimate, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    resp.runId,
    resp.providerId,
    resp.model,
    resp.usage.promptTokens,
    resp.usage.completionTokens,
    resp.cost.known ? resp.cost.amount : 0,
    resp.createdAt,
  );
}

chatRouter.post('/', async (req, res) => {
  const body = req.body as Partial<ChatRequest>;
  const sessionId = body.sessionId && body.sessionId.trim() ? body.sessionId : randomUUID();
  const providerId = body.providerId;
  const messages = body.messages;

  if (!providerId || !Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: 'providerId 与 messages 为必填项' });
    return;
  }
  const providers = loadProviders();
  const provider = providers.find((p) => p.id === providerId);
  if (!provider) {
    res.status(404).json({ error: `未知 provider: ${providerId}` });
    return;
  }

  const request: ChatRequest = {
    sessionId,
    providerId,
    model: body.model,
    messages,
    temperature: body.temperature,
    maxTokens: body.maxTokens,
  };

  ensureSession(sessionId);
  const userText = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';

  try {
    appendEvent(sessionId, 'run/start', { providerId, model: body.model ?? provider.defaultModel, userText });
    const resp = await chatOnce(provider, request);
    appendEvent(sessionId, 'llm/result', {
      runId: resp.runId,
      providerId: resp.providerId,
      model: resp.model,
      text: resp.text,
      usage: resp.usage,
      cost: resp.cost,
    });
    recordUsage(resp);
    appendEvent(sessionId, 'run/end', { runId: resp.runId, ok: true });
    db.prepare('UPDATE sessions SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), sessionId);
    res.json(resp);
  } catch (err) {
    const message = err instanceof Error ? err.message : '未知错误';
    appendEvent(sessionId, 'run/error', { providerId, message });
    res.status(502).json({ error: message, sessionId });
  }
});

chatRouter.get('/messages/:sessionId', (req, res) => {
  res.json({ sessionId: req.params.sessionId, messages: projectMessages(req.params.sessionId) });
});
