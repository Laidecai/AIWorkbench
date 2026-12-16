/**
 * 运行指标聚合：从事件流 / 队列 / 流程运行 / 用量记录派生，不落额外指标表。
 * 全部为只读查询；时间序列按天（UTC 日期，前端本地展示）。
 */
import { db } from '../db.js';

export interface OverviewMetrics {
  runs: { total: number; completed: number; failed: number; successRate: number; avgDurationMs: number };
  jobs: { total: number; completed: number; failed: number; retrying: number; queued: number; running: number };
  flows: { total: number; runs: number; completed: number; failed: number };
  usage: { calls: number; promptTokens: number; completionTokens: number; totalTokens: number; cost: number };
  alerts: { sent: number; suppressed: number; failed: number };
}

function one(sql: string): Record<string, number | string | null> {
  return db.prepare(sql).get() as Record<string, number | string | null> ?? {};
}

export function overview(): OverviewMetrics {
  // 流程运行：flow_runs 表有 started_at / finished_at，可算耗时
  const run = one(`SELECT COUNT(*) AS total,
      SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed,
      AVG(CASE WHEN finished_at IS NOT NULL AND started_at IS NOT NULL
        THEN (julianday(finished_at)-julianday(started_at))*86400000 ELSE NULL END) AS avgMs
    FROM flow_runs`);
  const total = Number(run.total ?? 0);
  const completed = Number(run.completed ?? 0);
  const failed = Number(run.failed ?? 0);

  const job = one(`SELECT COUNT(*) AS total,
      SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed,
      SUM(CASE WHEN status='retrying' THEN 1 ELSE 0 END) AS retrying,
      SUM(CASE WHEN status='queued' THEN 1 ELSE 0 END) AS queued,
      SUM(CASE WHEN status='running' THEN 1 ELSE 0 END) AS running
    FROM job_queue`);

  const flow = one(`SELECT (SELECT COUNT(*) FROM flows) AS total,
      (SELECT COUNT(*) FROM flow_runs) AS runs,
      (SELECT COUNT(*) FROM flow_runs WHERE status='completed') AS completed,
      (SELECT COUNT(*) FROM flow_runs WHERE status='failed') AS failed`);

  const usage = one(`SELECT COUNT(*) AS calls,
      COALESCE(SUM(prompt_tokens),0) AS promptTokens,
      COALESCE(SUM(completion_tokens),0) AS completionTokens,
      COALESCE(SUM(cost_estimate),0) AS cost FROM usage_records`);

  const alert = one(`SELECT
      SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END) AS sent,
      SUM(CASE WHEN status='suppressed' THEN 1 ELSE 0 END) AS suppressed,
      SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed
    FROM alert_events`);

  return {
    runs: {
      total, completed, failed,
      successRate: total ? Math.round((completed / total) * 1000) / 10 : 0,
      avgDurationMs: Math.round(Number(run.avgMs ?? 0)),
    },
    jobs: {
      total: Number(job.total ?? 0), completed: Number(job.completed ?? 0),
      failed: Number(job.failed ?? 0), retrying: Number(job.retrying ?? 0),
      queued: Number(job.queued ?? 0), running: Number(job.running ?? 0),
    },
    flows: {
      total: Number(flow.total ?? 0), runs: Number(flow.runs ?? 0),
      completed: Number(flow.completed ?? 0), failed: Number(flow.failed ?? 0),
    },
    usage: {
      calls: Number(usage.calls ?? 0),
      promptTokens: Number(usage.promptTokens ?? 0),
      completionTokens: Number(usage.completionTokens ?? 0),
      totalTokens: Number(usage.promptTokens ?? 0) + Number(usage.completionTokens ?? 0),
      cost: Math.round(Number(usage.cost ?? 0) * 10000) / 10000,
    },
    alerts: {
      sent: Number(alert.sent ?? 0), suppressed: Number(alert.suppressed ?? 0),
      failed: Number(alert.failed ?? 0),
    },
  };
}

export interface DailyPoint { date: string; runs: number; failures: number; jobs: number; tokens: number }

/** 最近 days 天按天聚合；无数据天补零，便于画趋势图。 */
export function daily(days = 7): DailyPoint[] {
  const n = Math.min(Math.max(days, 1), 90);
  const rows = db.prepare(`
    WITH RECURSIVE dates(d) AS (
      SELECT date('now', '-' || ? || ' days')
      UNION ALL SELECT date(d, '+1 day') FROM dates WHERE d < date('now')
    )
    SELECT dates.d AS date,
      (SELECT COUNT(*) FROM flow_runs WHERE date(started_at)=dates.d) AS runs,
      (SELECT COUNT(*) FROM flow_runs WHERE date(started_at)=dates.d AND status='failed') AS failures,
      (SELECT COUNT(*) FROM job_queue WHERE date(created_at)=dates.d) AS jobs,
      (SELECT COALESCE(SUM(prompt_tokens+completion_tokens),0) FROM usage_records WHERE date(created_at)=dates.d) AS tokens
    FROM dates ORDER BY dates.d
  `).all(n - 1) as Array<Record<string, number | string>>;
  return rows.map((r) => ({
    date: String(r.date), runs: Number(r.runs), failures: Number(r.failures),
    jobs: Number(r.jobs), tokens: Number(r.tokens),
  }));
}
