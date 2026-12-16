-- 迁移 005: 通知告警（Phase 6）
-- schemaVersion 4 -> 5
-- alert_rules：告警规则（匹配事件类型 + 条件 + 通知渠道 + 冷却窗口）
-- alert_events：告警触发/抑制历史（append-only，不 UPDATE 历史）

CREATE TABLE IF NOT EXISTS alert_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL,       -- 匹配的事件类型，如 run/error、node/start、job-failed
  conditions_json TEXT NOT NULL DEFAULT '{}',  -- 附加条件，如 {"kind":"flow-node-error"}
  channel TEXT NOT NULL DEFAULT 'log',  -- log / feishu / wecom / generic
  webhook_env TEXT,               -- env 变量名（不存 URL/密钥本身）
  enabled INTEGER NOT NULL DEFAULT 1,
  cooldown_minutes INTEGER NOT NULL DEFAULT 15,
  last_fired_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_alert_rules_enabled ON alert_rules(enabled, event_type);

CREATE TABLE IF NOT EXISTS alert_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rule_id TEXT NOT NULL,
  rule_name TEXT NOT NULL,
  source_run_id TEXT,
  source_event_id INTEGER,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,   -- sent / suppressed / failed
  message TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL
  -- 不设外键：告警历史 append-only，规则删除后历史仍保留（rule_id/rule_name 为快照）
);
CREATE INDEX IF NOT EXISTS idx_alert_events_created ON alert_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alert_events_rule ON alert_events(rule_id, created_at DESC);
