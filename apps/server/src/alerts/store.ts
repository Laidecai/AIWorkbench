/** 告警规则存储与历史记录（alert_rules / alert_events 表在 schemaVersion 5 建立）。 */
import { randomUUID } from 'node:crypto';
import { db } from '../db.js';
import type { Channel } from './notify.js';

export interface AlertRule {
  id: string;
  name: string;
  description: string;
  eventType: string;
  conditions: Record<string, unknown>;
  channel: Channel;
  webhookEnv: string | null;
  enabled: boolean;
  cooldownMinutes: number;
  lastFiredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AlertEvent {
  id: number;
  ruleId: string;
  ruleName: string;
  sourceRunId: string | null;
  sourceEventId: number | null;
  channel: Channel;
  status: 'sent' | 'suppressed' | 'failed';
  message: string;
  error: string | null;
  createdAt: string;
}

type RuleRow = {
  id: string; name: string; description: string; event_type: string;
  conditions_json: string; channel: Channel; webhook_env: string | null;
  enabled: number; cooldown_minutes: number; last_fired_at: string | null;
  created_at: string; updated_at: string;
};

function toRule(r: RuleRow): AlertRule {
  return {
    id: r.id, name: r.name, description: r.description,
    eventType: r.event_type, conditions: JSON.parse(r.conditions_json) as Record<string, unknown>,
    channel: r.channel, webhookEnv: r.webhook_env, enabled: Boolean(r.enabled),
    cooldownMinutes: r.cooldown_minutes, lastFiredAt: r.last_fired_at,
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

export function listRules(): AlertRule[] {
  const rows = db.prepare('SELECT * FROM alert_rules ORDER BY created_at DESC').all() as RuleRow[];
  return rows.map(toRule);
}

export function getRule(id: string): AlertRule | null {
  const row = db.prepare('SELECT * FROM alert_rules WHERE id = ?').get(id) as RuleRow | undefined;
  return row ? toRule(row) : null;
}

export interface RuleInput {
  name: string;
  description?: string;
  eventType: string;
  conditions?: Record<string, unknown>;
  channel: Channel;
  webhookEnv?: string | null;
  enabled?: boolean;
  cooldownMinutes?: number;
}

export function createRule(input: RuleInput): AlertRule {
  if (!input.name?.trim() || !input.eventType?.trim()) throw new Error('name 与 eventType 为必填项');
  if (!['log', 'feishu', 'wecom', 'generic'].includes(input.channel)) throw new Error(`非法渠道: ${input.channel}`);
  const id = randomUUID();
  const at = new Date().toISOString();
  db.prepare(
    `INSERT INTO alert_rules (id, name, description, event_type, conditions_json, channel, webhook_env,
       enabled, cooldown_minutes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, input.name.trim(), input.description ?? '', input.eventType.trim(),
    JSON.stringify(input.conditions ?? {}), input.channel, input.webhookEnv ?? null,
    input.enabled === false ? 0 : 1, Math.max(0, input.cooldownMinutes ?? 15), at, at);
  return getRule(id)!;
}

export function updateRule(id: string, patch: Partial<RuleInput>): AlertRule | null {
  const existing = getRule(id);
  if (!existing) return null;
  const merged: AlertRule = {
    ...existing,
    ...patch,
    eventType: patch.eventType ?? existing.eventType,
    name: patch.name ?? existing.name,
    conditions: patch.conditions ?? existing.conditions,
    channel: patch.channel ?? existing.channel,
    webhookEnv: patch.webhookEnv !== undefined ? patch.webhookEnv : existing.webhookEnv,
    cooldownMinutes: patch.cooldownMinutes ?? existing.cooldownMinutes,
    enabled: patch.enabled ?? existing.enabled,
    updatedAt: new Date().toISOString(),
  };
  db.prepare(
    `UPDATE alert_rules SET name=?, description=?, event_type=?, conditions_json=?, channel=?,
       webhook_env=?, enabled=?, cooldown_minutes=?, updated_at=? WHERE id=?`,
  ).run(merged.name, merged.description, merged.eventType, JSON.stringify(merged.conditions),
    merged.channel, merged.webhookEnv, merged.enabled ? 1 : 0, merged.cooldownMinutes,
    merged.updatedAt, id);
  return getRule(id);
}

export function deleteRule(id: string): boolean {
  return db.prepare('DELETE FROM alert_rules WHERE id = ?').run(id).changes > 0;
}

export function markFired(id: string): void {
  db.prepare('UPDATE alert_rules SET last_fired_at = ? WHERE id = ?').run(new Date().toISOString(), id);
}

export function recordAlert(input: {
  ruleId: string; ruleName: string; sourceRunId?: string | null; sourceEventId?: number | null;
  channel: Channel; status: AlertEvent['status']; message: string; error?: string | null;
}): AlertEvent {
  const at = new Date().toISOString();
  const r = db.prepare(
    `INSERT INTO alert_events (rule_id, rule_name, source_run_id, source_event_id, channel, status, message, error, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(input.ruleId, input.ruleName, input.sourceRunId ?? null, input.sourceEventId ?? null,
    input.channel, input.status, input.message, input.error ?? null, at);
  return getAlertEvent(Number(r.lastInsertRowid))!;
}

function getAlertEvent(id: number): AlertEvent | null {
  const row = db.prepare('SELECT * FROM alert_events WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? {
    id: Number(row.id), ruleId: row.rule_id as string, ruleName: row.rule_name as string,
    sourceRunId: (row.source_run_id as string) ?? null,
    sourceEventId: row.source_event_id ? Number(row.source_event_id) : null,
    channel: row.channel as Channel, status: row.status as AlertEvent['status'],
    message: row.message as string, error: (row.error as string) ?? null,
    createdAt: row.created_at as string,
  } : null;
}

export function listAlerts(limit = 50): AlertEvent[] {
  const rows = db.prepare('SELECT * FROM alert_events ORDER BY created_at DESC, id DESC LIMIT ?')
    .all(Math.min(limit, 200)) as Record<string, unknown>[];
  return rows.map((row) => ({
    id: Number(row.id), ruleId: row.rule_id as string, ruleName: row.rule_name as string,
    sourceRunId: (row.source_run_id as string) ?? null,
    sourceEventId: row.source_event_id ? Number(row.source_event_id) : null,
    channel: row.channel as Channel, status: row.status as AlertEvent['status'],
    message: row.message as string, error: (row.error as string) ?? null,
    createdAt: row.created_at as string,
  }));
}
