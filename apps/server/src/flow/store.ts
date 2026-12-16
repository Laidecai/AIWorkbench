/** 流程定义存储：CRUD + 版本快照（flows / flow_versions 表在 schemaVersion 1 已建）。 */
import { randomUUID } from 'node:crypto';
import { db } from '../db.js';
import type { FlowDefinition } from '@ai-workbench/shared';
import { validateFlow } from './schema.js';

export interface FlowRow {
  id: string;
  name: string;
  definition: FlowDefinition;
  version: number;
  updatedAt: string;
}

function rowToFlow(row: {
  id: string; name: string; definition_json: string; version: number; updated_at: string;
}): FlowRow {
  return {
    id: row.id,
    name: row.name,
    definition: JSON.parse(row.definition_json) as FlowDefinition,
    version: row.version,
    updatedAt: row.updated_at,
  };
}

export function listFlows(): FlowRow[] {
  const rows = db
    .prepare('SELECT id, name, definition_json, version, updated_at FROM flows ORDER BY updated_at DESC')
    .all() as Array<{ id: string; name: string; definition_json: string; version: number; updated_at: string }>;
  return rows.map(rowToFlow);
}

export function getFlow(id: string): FlowRow | null {
  const row = db
    .prepare('SELECT id, name, definition_json, version, updated_at FROM flows WHERE id = ?')
    .get(id) as { id: string; name: string; definition_json: string; version: number; updated_at: string } | undefined;
  return row ? rowToFlow(row) : null;
}

/** 保存流程：新建 version=1，更新时 version+1 并写版本快照。 */
export function saveFlow(definition: FlowDefinition): FlowRow {
  const check = validateFlow(definition);
  if (!check.ok) throw new Error(`流程定义校验失败: ${check.errors}`);
  const at = new Date().toISOString();
  const id = definition.id ?? randomUUID();
  const existing = getFlow(id);
  const version = (existing?.version ?? 0) + 1;
  const saved: FlowDefinition = { ...definition, id, createdAt: existing?.definition.createdAt ?? at };

  db.prepare(
    `INSERT INTO flows (id, name, definition_json, version, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, definition_json=excluded.definition_json,
       version=excluded.version, updated_at=excluded.updated_at`,
  ).run(id, saved.name, JSON.stringify(saved), version, at);
  db.prepare(
    'INSERT INTO flow_versions (flow_id, version, definition_json, created_at) VALUES (?, ?, ?, ?)',
  ).run(id, version, JSON.stringify(saved), at);

  return { id, name: saved.name, definition: saved, version, updatedAt: at };
}

export function listFlowVersions(flowId: string): Array<{ version: number; createdAt: string }> {
  const rows = db
    .prepare('SELECT version, created_at FROM flow_versions WHERE flow_id = ? ORDER BY version DESC')
    .all(flowId) as Array<{ version: number; created_at: string }>;
  return rows.map((r) => ({ version: r.version, createdAt: r.created_at }));
}

/** 读取指定版本快照。 */
export function getFlowVersion(flowId: string, version: number): FlowDefinition | null {
  const row = db
    .prepare('SELECT definition_json FROM flow_versions WHERE flow_id = ? AND version = ?')
    .get(flowId, version) as { definition_json: string } | undefined;
  return row ? (JSON.parse(row.definition_json) as FlowDefinition) : null;
}

/**
 * 回滚到历史版本：把快照内容作为新版本写入（version 递增），不删除也不复用旧版本。
 * 这样版本链完整可审计，与「事件追加、版本只增不减」的契约一致。
 */
export function rollbackFlow(flowId: string, version: number): FlowRow | null {
  const snapshot = getFlowVersion(flowId, version);
  if (!snapshot) return null;
  return saveFlow({ ...snapshot, id: flowId });
}

export function deleteFlow(id: string): boolean {
  const r = db.prepare('DELETE FROM flows WHERE id = ?').run(id);
  return r.changes > 0;
}
