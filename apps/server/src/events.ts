/** 追加式事件日志：会话与运行状态全部由事件流派生，禁止 UPDATE/DELETE 事件。 */
import { db } from './db.js';
import type { RunEventType, StoredRunEvent } from '@ai-workbench/shared';

export function appendEvent(
  runId: string,
  type: RunEventType,
  payload: Record<string, unknown>,
): StoredRunEvent {
  const row = db
    .prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM run_events WHERE run_id = ?')
    .get(runId) as { next: number };
  const event: StoredRunEvent = {
    runId,
    seq: row.next,
    type,
    payloadJson: JSON.stringify({ ...payload, at: new Date().toISOString() }),
    createdAt: new Date().toISOString(),
  };
  db.prepare(
    'INSERT INTO run_events (run_id, seq, event_type, payload_json, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(event.runId, event.seq, event.type, event.payloadJson, event.createdAt);
  return event;
}

export function getRunEvents(runId: string): StoredRunEvent[] {
  const rows = db
    .prepare('SELECT run_id, seq, event_type, payload_json, created_at FROM run_events WHERE run_id = ? ORDER BY seq')
    .all(runId) as Array<{
    run_id: string;
    seq: number;
    event_type: string;
    payload_json: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    runId: r.run_id,
    seq: r.seq,
    type: r.event_type as RunEventType,
    payloadJson: r.payload_json,
    createdAt: r.created_at,
  }));
}

/** 从事件流投影出会话消息（对话历史）。 */
export interface ProjectedMessage {
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export function projectMessages(sessionId: string): ProjectedMessage[] {
  const events = getRunEvents(sessionId);
  const out: ProjectedMessage[] = [];
  // 每个 run/start 开启一个轮次；若该轮次随后出现 llm/result 则投影为对话，
  // 若出现 run/error 则丢弃该轮次的用户消息。事件本身仍完整保留供审计。
  let pendingUser: { text: string; createdAt: string } | null = null;
  for (const e of events) {
    if (e.type === 'run/start') {
      try {
        const payload = JSON.parse(e.payloadJson) as Record<string, unknown>;
        if (typeof payload.userText === 'string') {
          pendingUser = { text: payload.userText, createdAt: e.createdAt };
        }
      } catch {
        // 跳过无法解析的事件
      }
      continue;
    }
    if (e.type === 'run/error') {
      pendingUser = null;
      continue;
    }
    if (e.type !== 'llm/result') continue;
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(e.payloadJson) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (pendingUser) {
      out.push({ role: 'user', content: pendingUser.text, createdAt: pendingUser.createdAt });
      pendingUser = null;
    }
    if (typeof payload.text === 'string') {
      out.push({ role: 'assistant', content: payload.text, createdAt: e.createdAt });
    }
  }
  return out;
}
