/**
 * 数据库初始化 / 迁移执行器（幂等）。
 * - 读取 scripts/migrations/NNN-*.sql，按编号顺序执行
 * - 执行记录写入 schema_migrations 表，已执行的迁移自动跳过
 * - 校验 config/app.json 的 database.schemaVersion 与实际执行的最大迁移号一致
 * - 表结构以迁移脚本为准；apps/server/src/db.ts 的 CREATE TABLE 仅作运行时兜底
 */
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const dbPath = join(ROOT, 'data/workbench.db');
mkdirSync(dirname(dbPath), { recursive: true });

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

// 迁移记录表自身先建（不属于任何迁移，是基础设施）
db.exec(`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    filename TEXT NOT NULL,
    applied_at TEXT NOT NULL
  );
`);

const applied = new Set(
  db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version),
);

const dir = join(ROOT, 'scripts/migrations');
const files = readdirSync(dir)
  .filter((f) => /^\d{3}-.*\.sql$/.test(f))
  .sort();

let ran = 0;
for (const file of files) {
  const version = Number(file.slice(0, 3));
  if (applied.has(version)) {
    console.log(`[skip] ${file} (已执行)`);
    continue;
  }
  const sql = readFileSync(join(dir, file), 'utf8');
  db.exec('BEGIN');
  try {
    db.exec(sql);
    db.prepare('INSERT INTO schema_migrations (version, filename, applied_at) VALUES (?, ?, ?)')
      .run(version, file, new Date().toISOString());
    db.exec('COMMIT');
    console.log(`[apply] ${file} -> schemaVersion ${version}`);
    ran++;
  } catch (e) {
    db.exec('ROLLBACK');
    console.error(`[fail] ${file}: ${e.message}`);
    db.close();
    process.exit(1);
  }
}

// 校验 app.json 的 schemaVersion 与已执行迁移对齐
const app = JSON.parse(readFileSync(join(ROOT, 'config/app.json'), 'utf8'));
const declared = app.database?.schemaVersion ?? 0;
const executed = db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version);
const maxApplied = Math.max(0, ...executed);
if (declared !== maxApplied) {
  console.error(`[FAIL] app.json schemaVersion=${declared} 与已执行迁移最大版本=${maxApplied} 不一致`);
  db.close();
  process.exit(1);
}

console.log(`数据库就绪: ${dbPath} (schemaVersion ${declared}, 本次执行 ${ran} 个迁移)`);
db.close();
