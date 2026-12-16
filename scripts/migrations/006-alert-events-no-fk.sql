-- 迁移 006: 移除 alert_events 的 rule_id 外键（修复规则删除被历史阻止）
-- schemaVersion 5 -> 6
-- 理由：告警历史 append-only，规则删除后历史须保留；rule_id/rule_name 已是事件时点快照，
-- 不需要引用完整性。SQLite 不支持 ALTER DROP CONSTRAINT，故重建表。

CREATE TABLE IF NOT EXISTS alert_events_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rule_id TEXT NOT NULL,
  rule_name TEXT NOT NULL,
  source_run_id TEXT,
  source_event_id INTEGER,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  message TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL
);

INSERT INTO alert_events_new (id, rule_id, rule_name, source_run_id, source_event_id, channel, status, message, error, created_at)
SELECT id, rule_id, rule_name, source_run_id, source_event_id, channel, status, message, error, created_at
FROM alert_events;

DROP TABLE alert_events;
ALTER TABLE alert_events_new RENAME TO alert_events;

CREATE INDEX IF NOT EXISTS idx_alert_events_created ON alert_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alert_events_rule ON alert_events(rule_id, created_at DESC);
