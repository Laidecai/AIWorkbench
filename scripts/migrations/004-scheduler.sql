-- 迁移 004: 任务队列与定时任务（Phase 4）
-- schemaVersion 3 -> 4
-- job_queue：统一执行队列，承载流程执行与定时触发，支持并发上限与失败重试。
-- scheduled_jobs：cron 定时任务定义，触发后入 job_queue。

CREATE TABLE IF NOT EXISTS job_queue (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,              -- 'flow-run' | 'orchestration' | 'timer'
  ref_id TEXT NOT NULL,            -- flow id / run id / scheduled job id
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'queued',  -- queued/running/completed/failed/retrying
  priority INTEGER NOT NULL DEFAULT 0,     -- 数值越大越优先
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  retry_delay_ms INTEGER NOT NULL DEFAULT 1000,
  error TEXT,
  result_ref TEXT,
  created_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT,
  next_retry_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_job_queue_status ON job_queue(status, priority DESC, created_at);
CREATE INDEX IF NOT EXISTS idx_job_queue_retry ON job_queue(status, next_retry_at);

CREATE TABLE IF NOT EXISTS scheduled_jobs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  flow_id TEXT NOT NULL,
  cron TEXT NOT NULL,              -- 5 段 cron: min hour dom mon dow
  enabled INTEGER NOT NULL DEFAULT 1,
  timezone TEXT NOT NULL DEFAULT 'Asia/Shanghai',
  last_run_at TEXT,
  next_run_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (flow_id) REFERENCES flows(id)
);
CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_next ON scheduled_jobs(enabled, next_run_at);
