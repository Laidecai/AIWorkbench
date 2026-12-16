import { useCallback, useEffect, useState } from 'react';
import { Button, Input, Select } from 'tdesign-react';
import { api, type AlertRule, type AlertEvent } from './api';

const C = { navy: '#2B4C6F', orange: '#C0714A', cream: '#FBF9F6', pale: '#E3ECF4', ink: '#1F3548', green: '#3F7D6E', red: '#B4472E' };

type Metrics = Awaited<ReturnType<typeof api.metrics>>;
type Daily = Awaited<ReturnType<typeof api.dailyMetrics>>;

const CHANNELS = [
  { value: 'log', label: '日志' },
  { value: 'feishu', label: '飞书' },
  { value: 'wecom', label: '企微' },
  { value: 'generic', label: '通用 Webhook' },
];

const EVENT_TYPES = [
  { value: 'run/error', label: '运行错误 (run/error)' },
  { value: 'node/start', label: '节点开始 (node/start)' },
  { value: 'llm/result', label: 'LLM 结果 (llm/result)' },
];

const STATUS_COLOR: Record<string, string> = { sent: C.green, suppressed: '#7C93A8', failed: C.red };

export default function OpsDashboard() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [daily, setDaily] = useState<Daily['points']>([]);
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [notice, setNotice] = useState('');

  const [ruleName, setRuleName] = useState('失败告警');
  const [ruleEvent, setRuleEvent] = useState('run/error');
  const [ruleKind, setRuleKind] = useState('flow-node-error');
  const [ruleChannel, setRuleChannel] = useState('log');
  const [ruleWebhook, setRuleWebhook] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [m, d, r, a] = await Promise.all([
        api.metrics(), api.dailyMetrics(7), api.alertRules(), api.alertEvents(30),
      ]);
      setMetrics(m); setDaily(d.points); setRules(r.rules); setAlerts(a.alerts);
    } catch (e) { setNotice(String(e)); }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const handleCreate = async () => {
    try {
      await api.createAlertRule({
        name: ruleName, description: '', eventType: ruleEvent,
        conditions: ruleKind ? { kind: ruleKind } : {},
        channel: ruleChannel as AlertRule['channel'],
        webhookEnv: ruleWebhook || null, enabled: true, cooldownMinutes: 15,
      });
      setNotice('告警规则已创建');
      await refresh();
    } catch (e) { setNotice(String(e)); }
  };

  const box = { background: '#FFFFFF', border: `1px solid ${C.pale}`, padding: 12, overflowY: 'auto' as const };
  const title = { fontWeight: 600, marginBottom: 8, color: C.navy };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 12, padding: 16, height: 'calc(100vh - 96px)' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0, overflowY: 'auto' }}>
        {/* 指标卡片 */}
        <div style={box}>
          <div style={title}>运行指标</div>
          {!metrics ? <div style={{ fontSize: 12, color: '#7C93A8' }}>加载中...</div> : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              <MetricCard label="流程运行" value={String(metrics.runs.total)} sub={`成功 ${metrics.runs.successRate}% · 失败 ${metrics.runs.failed}`} />
              <MetricCard label="任务队列" value={String(metrics.jobs.total)} sub={`完成 ${metrics.jobs.completed} · 重试 ${metrics.jobs.retrying ?? 0}`} />
              <MetricCard label="Token 用量" value={metrics.usage.totalTokens.toLocaleString()} sub={`调用 ${metrics.usage.calls} 次`} />
              <MetricCard label="告警" value={String((metrics.alerts.sent ?? 0) + (metrics.alerts.failed ?? 0))} sub={`抑制 ${metrics.alerts.suppressed ?? 0}`} />
            </div>
          )}
        </div>
        {/* 趋势图 */}
        <div style={box}>
          <div style={title}>近 7 天趋势（运行 / 失败 / 任务）</div>
          <TrendChart points={daily} />
        </div>
        {/* 告警历史 */}
        <div style={{ ...box, flex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={title}>告警历史（{alerts.length}）</span>
            <Button size="small" variant="outline" onClick={() => void api.evaluateAlerts().then((r) => setNotice(`评估完成：发送 ${r.sent}、抑制 ${r.suppressed}、失败 ${r.failed}`)).catch((e) => setNotice(String(e)))}>
              立即评估
            </Button>
          </div>
          {alerts.length === 0 && <div style={{ fontSize: 12, color: '#7C93A8' }}>暂无告警记录</div>}
          {alerts.map((a) => (
            <div key={a.id} style={{ borderBottom: `1px solid ${C.pale}`, padding: '6px 0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>{a.ruleName}</span>
                <span style={{ fontSize: 11, color: STATUS_COLOR[a.status] }}>{a.status}</span>
              </div>
              <div style={{ fontSize: 11, color: '#5A7186', wordBreak: 'break-all' }}>{a.message}</div>
              <div style={{ fontSize: 10, color: '#7C93A8' }}>{a.createdAt} · {a.channel}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 右：告警规则 */}
      <div style={box}>
        <div style={title}>告警规则（{rules.length}）</div>
        <Input value={ruleName} onChange={setRuleName} size="small" placeholder="规则名称" style={{ marginBottom: 8 }} />
        <div style={{ fontSize: 11, color: '#5A7186', marginBottom: 4 }}>事件类型</div>
        <Select value={ruleEvent} onChange={(v) => setRuleEvent(String(v ?? ''))} options={EVENT_TYPES} size="small" style={{ width: '100%', marginBottom: 8 }} />
        <div style={{ fontSize: 11, color: '#5A7186', marginBottom: 4 }}>kind 过滤（留空=不过滤）</div>
        <Input value={ruleKind} onChange={setRuleKind} size="small" placeholder="如 flow-node-error" style={{ marginBottom: 8 }} />
        <div style={{ fontSize: 11, color: '#5A7186', marginBottom: 4 }}>通知渠道</div>
        <Select value={ruleChannel} onChange={(v) => setRuleChannel(String(v ?? 'log'))} options={CHANNELS} size="small" style={{ width: '100%', marginBottom: 8 }} />
        {ruleChannel !== 'log' && (
          <>
            <div style={{ fontSize: 11, color: '#5A7186', marginBottom: 4 }}>Webhook env 变量名</div>
            <Input value={ruleWebhook} onChange={setRuleWebhook} size="small" placeholder="如 FEISHU_ALERT_WEBHOOK" style={{ marginBottom: 8 }} />
          </>
        )}
        <Button size="small" theme="primary" block onClick={() => void handleCreate()}>创建规则</Button>

        <div style={{ borderTop: `1px solid ${C.pale}`, marginTop: 12, paddingTop: 8 }}>
          {rules.map((r) => (
            <div key={r.id} style={{ border: `1px solid ${C.pale}`, padding: 8, marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <strong style={{ fontSize: 12 }}>{r.name}</strong>
                <span style={{ fontSize: 10, color: r.enabled ? C.green : '#7C93A8' }}>{r.enabled ? '启用' : '停用'}</span>
              </div>
              <div style={{ fontSize: 10, color: '#5A7186', marginTop: 3 }}>
                {r.eventType} · {r.channel} · 冷却 {r.cooldownMinutes}min
              </div>
              <div style={{ fontSize: 10, color: '#7C93A8' }}>
                {r.lastFiredAt ? `上次触发 ${r.lastFiredAt}` : '尚未触发'}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <Button size="small" variant="outline" onClick={() => void api.updateAlertRule(r.id, { enabled: !r.enabled }).then(refresh)}>
                  {r.enabled ? '停用' : '启用'}
                </Button>
                <Button size="small" variant="outline" theme="danger" onClick={() => void api.deleteAlertRule(r.id).then(refresh)}>删除</Button>
              </div>
            </div>
          ))}
        </div>
        {notice && <div style={{ fontSize: 11, color: C.orange, marginTop: 8, wordBreak: 'break-all' }}>{notice}</div>}
      </div>
    </div>
  );
}

function MetricCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div style={{ border: `1px solid ${C.pale}`, padding: 10 }}>
      <div style={{ fontSize: 11, color: '#5A7186' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 600, color: C.navy, marginTop: 2 }}>{value}</div>
      <div style={{ fontSize: 10, color: '#7C93A8', marginTop: 2 }}>{sub}</div>
    </div>
  );
}

function TrendChart({ points }: { points: Array<{ date: string; runs: number; failures: number; jobs: number }> }) {
  if (!points.length) return <div style={{ fontSize: 12, color: '#7C93A8' }}>暂无数据</div>;
  const max = Math.max(1, ...points.map((p) => Math.max(p.runs, p.jobs)));
  const w = 680, h = 140, barW = Math.floor(w / points.length) - 8;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 160 }}>
      <line x1={0} y1={h - 20} x2={w} y2={h - 20} stroke={C.pale} />
      {points.map((p, i) => {
        const x = i * Math.floor(w / points.length) + 4;
        const rh = Math.round((p.runs / max) * (h - 40));
        const jh = Math.round((p.jobs / max) * (h - 40));
        const fh = Math.round((p.failures / max) * (h - 40));
        return (
          <g key={p.date}>
            <rect x={x} y={h - 20 - rh} width={barW / 2} height={rh} fill={C.navy} />
            <rect x={x + barW / 2 + 2} y={h - 20 - jh} width={barW / 2} height={jh} fill={C.orange} />
            {p.failures > 0 && <rect x={x + barW / 4} y={h - 20 - fh} width={2} height={fh} fill={C.red} />}
            <text x={x} y={h - 4} fontSize={9} fill="#7C93A8">{p.date.slice(5)}</text>
          </g>
        );
      })}
    </svg>
  );
}
