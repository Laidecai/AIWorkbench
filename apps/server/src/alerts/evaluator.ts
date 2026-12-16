/**
 * 告警评估器：扫描 run_events 中的错误事件，匹配启用规则并通知。
 * - 去重：同一 (rule_id, source_event_id) 只处理一次（alert_events 记录）
 * - 冷却：同规则 last_fired_at 在 cooldown_minutes 内则抑制，并记 suppressed 事件
 * - 条件：conditions.kind 匹配 payload.kind，conditions.errorContains 匹配 message 子串
 * - mock 模式：notify 只返回意图，但仍写 alert_events（status=sent，detail 含 mock 前缀）
 */
import { db } from '../db.js';
import { isMockMode } from '../providers/chat.js';
import { listRules, markFired, recordAlert } from './store.js';
import { notify } from './notify.js';

interface EventRow {
  id: number;
  run_id: string;
  event_type: string;
  payload_json: string;
  created_at: string;
}

/** 取某事件是否已被某规则处理过。 */
function alreadyHandled(ruleId: string, eventId: number): boolean {
  return Boolean(db.prepare(
    'SELECT 1 FROM alert_events WHERE rule_id = ? AND source_event_id = ? LIMIT 1',
  ).get(ruleId, eventId));
}

function inCooldown(lastFiredAt: string | null, minutes: number): boolean {
  if (!lastFiredAt || minutes <= 0) return false;
  return Date.now() - new Date(lastFiredAt).getTime() < minutes * 60_000;
}

/** 构造人类可读告警消息。 */
function buildMessage(ruleName: string, event: EventRow, payload: Record<string, unknown>): string {
  const kind = String(payload.kind ?? event.event_type);
  const msg = String(payload.message ?? payload.error ?? '');
  return `[${ruleName}] ${kind} · run=${event.run_id.slice(0, 8)}${msg ? ` · ${msg.slice(0, 160)}` : ''}`;
}

/** 一次评估，返回本次发送/抑制/失败数量。 */
export async function evaluateAlerts(): Promise<{ sent: number; suppressed: number; failed: number }> {
  const rules = listRules().filter((r) => r.enabled);
  const result = { sent: 0, suppressed: 0, failed: 0 };
  if (!rules.length) return result;

  // 只扫描错误类事件（event_type 含 error / node-result 中失败由 conditions.kind 匹配）
  const events = db.prepare(
    "SELECT id, run_id, event_type, payload_json, created_at FROM run_events WHERE event_type IN ('run/error','llm/result','node/start') ORDER BY id DESC LIMIT 500",
  ).all() as unknown as EventRow[];

  for (const event of events) {
    let payload: Record<string, unknown>;
    try { payload = JSON.parse(event.payload_json) as Record<string, unknown>; }
    catch { continue; }

    for (const rule of rules) {
      if (rule.eventType !== event.event_type) continue;
      if (alreadyHandled(rule.id, event.id)) continue;

      // 附加条件
      const cond = rule.conditions;
      if (cond.kind && String(payload.kind ?? '') !== String(cond.kind)) continue;
      if (cond.errorContains && !String(payload.message ?? '').includes(String(cond.errorContains))) continue;

      const message = buildMessage(rule.name, event, payload);

      if (inCooldown(rule.lastFiredAt, rule.cooldownMinutes)) {
        recordAlert({
          ruleId: rule.id, ruleName: rule.name, sourceRunId: event.run_id, sourceEventId: event.id,
          channel: rule.channel, status: 'suppressed', message,
        });
        result.suppressed++;
        continue;
      }

      try {
        const res = await notify({
          channel: rule.channel, message, title: 'AI Workbench 告警',
          webhookEnv: rule.webhookEnv, mock: isMockMode(),
        });
        markFired(rule.id);
        recordAlert({
          ruleId: rule.id, ruleName: rule.name, sourceRunId: event.run_id, sourceEventId: event.id,
          channel: rule.channel, status: 'sent', message: `${message} · ${res.detail}`,
        });
        result.sent++;
      } catch (e) {
        recordAlert({
          ruleId: rule.id, ruleName: rule.name, sourceRunId: event.run_id, sourceEventId: event.id,
          channel: rule.channel, status: 'failed', message, error: (e as Error).message.slice(0, 300),
        });
        result.failed++;
      }
    }
  }
  return result;
}

let timer: ReturnType<typeof setInterval> | null = null;
const EVAL_INTERVAL_MS = 60_000;

export function startAlertEvaluator(): void {
  if (timer) return;
  timer = setInterval(() => { void evaluateAlerts(); }, EVAL_INTERVAL_MS);
  timer.unref?.();
  console.log('[alerts] evaluator started');
}

export function stopAlertEvaluator(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
