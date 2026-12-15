/**
 * 手动初始化数据库（server 启动时也会自动建表）。
 * 使用 Node 内置 node:sqlite，无需原生编译依赖。
 * 表结构必须与 apps/server/src/db.ts 保持同步；结构变更请写迁移脚本。
 */
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const dbPath = join(ROOT, 'data/workbench.db');
mkdirSync(dirname(dbPath), { recursive: true });

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS run_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(run_id, seq)
  );
  CREATE INDEX IF NOT EXISTS idx_run_events_run_seq ON run_events(run_id, seq);
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS prompts (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, content TEXT NOT NULL,
    variables_json TEXT NOT NULL DEFAULT '[]', updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS flows (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, definition_json TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS flow_versions (
    flow_id TEXT NOT NULL, version INTEGER NOT NULL,
    definition_json TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY(flow_id, version)
  );
  CREATE TABLE IF NOT EXISTS usage_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL,
    provider_id TEXT NOT NULL, model TEXT NOT NULL,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    cost_estimate REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL
  );
`);

console.log(`数据库就绪: ${dbPath}`);
db.close();
