-- 迁移 002: 并行编排（Run / Task / Worker）
-- schemaVersion 1 -> 2
-- 设计参考 Orca / T3 Code：Run 为持久命名空间，Task 为工作项，Dispatch(Worker) 为一次执行尝试。

CREATE TABLE IF NOT EXISTS orchestration_runs (
  id TEXT PRIMARY KEY,
  objective TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orchestration_tasks (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  title TEXT NOT NULL,
  spec TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  depends_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (run_id) REFERENCES orchestration_runs(id)
);
CREATE INDEX IF NOT EXISTS idx_tasks_run_status ON orchestration_tasks(run_id, status);

CREATE TABLE IF NOT EXISTS orchestration_workers (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  harness_id TEXT NOT NULL,
  worktree_path TEXT,
  branch TEXT,
  status TEXT NOT NULL DEFAULT 'starting',
  mock INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (run_id) REFERENCES orchestration_runs(id),
  FOREIGN KEY (task_id) REFERENCES orchestration_tasks(id)
);
CREATE INDEX IF NOT EXISTS idx_workers_run_status ON orchestration_workers(run_id, status);

-- Worker 生命周期事件写入既有 run_events（append-only），run_id 使用 worker id 前缀以便回放。
