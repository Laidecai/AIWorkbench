-- 迁移 003: 流程执行记录（Phase 3）
-- schemaVersion 2 -> 3
-- flows / flow_versions 表在 schemaVersion 1 已存在，本迁移只新增执行记录表。
CREATE TABLE IF NOT EXISTS flow_runs (
  id TEXT PRIMARY KEY,
  flow_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',
  steps_json TEXT NOT NULL DEFAULT '[]',
  started_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_flow_runs_flow_started ON flow_runs(flow_id, started_at);
