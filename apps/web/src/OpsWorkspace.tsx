import { useCallback, useEffect, useState } from 'react';
import { Button, Input, Select } from 'tdesign-react';
import type { QueueJob, ScheduledJob } from '@ai-workbench/shared';
import { api } from './api';

const C = { navy: '#2B4C6F', orange: '#C0714A', cream: '#FBF9F6', pale: '#E3ECF4', ink: '#1F3548' };

const STATUS_COLOR: Record<string, string> = {
  queued: '#5A7186', running: C.navy, completed: '#3F7D6E',
  failed: '#B4472E', retrying: C.orange,
};

interface FlowSummary { id: string; name: string; version: number }

export default function OpsWorkspace() {
  const [jobs, setJobs] = useState<QueueJob[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [schedules, setSchedules] = useState<ScheduledJob[]>([]);
  const [flows, setFlows] = useState<FlowSummary[]>([]);
  const [notice, setNotice] = useState('');
  const [cronPreview, setCronPreview] = useState('');

  // 定时任务表单
  const [schedName, setSchedName] = useState('定时执行流程');
  const [schedFlow, setSchedFlow] = useState('');
  const [schedCron, setSchedCron] = useState('*/5 * * * *');

  // 回滚选中
  const [rollbackFlow, setRollbackFlow] = useState('');
  const [rollbackVersion, setRollbackVersion] = useState(1);

  const refresh = useCallback(async () => {
    try {
      const [j, s] = await Promise.all([api.listJobs(), api.listSchedules()]);
      setJobs(j.jobs);
      setStats(j.stats);
      setSchedules(s.jobs);
    } catch (e) { setNotice(String(e)); }
  }, []);

  const loadFlows = useCallback(async () => {
    try {
      const r = await api.listFlows();
      setFlows(r.flows.map((f) => ({ id: f.id, name: f.name, version: f.version })));
      if (r.flows.length && !schedFlow) setSchedFlow(r.flows[0].id);
      if (r.flows.length && !rollbackFlow) setRollbackFlow(r.flows[0].id);
    } catch (e) { setNotice(String(e)); }
  }, [schedFlow, rollbackFlow]);

  useEffect(() => {
    void refresh();
    void loadFlows();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, [refresh, loadFlows]);

  const handleCreateSchedule = async () => {
    if (!schedName || !schedFlow || !schedCron) return setNotice('请填完整：名称 / 流程 / cron');
    try {
      await api.createSchedule({ name: schedName, flowId: schedFlow, cron: schedCron });
      setNotice('定时任务已创建');
      await refresh();
    } catch (e) { setNotice(String(e)); }
  };

  const handleRollback = async () => {
    if (!rollbackFlow) return setNotice('请选择流程');
    try {
      const r = await api.rollbackFlow(rollbackFlow, rollbackVersion);
      setNotice(`已回滚：生成 v${r.version}`);
      await loadFlows();
    } catch (e) { setNotice(String(e)); }
  };

  const box = { background: '#FFFFFF', border: `1px solid ${C.pale}`, padding: 12, overflowY: 'auto' as const };
  const sectionTitle = { fontWeight: 600, marginBottom: 8, color: C.navy };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr 300px', gap: 12, padding: 16, height: 'calc(100vh - 96px)' }}>
      {/* 左：定时任务 + 回滚 */}
      <div style={box}>
        <div style={sectionTitle}>定时任务</div>
        <div style={{ fontSize: 11, color: '#5A7186', marginBottom: 4 }}>名称</div>
        <Input value={schedName} onChange={setSchedName} size="small" style={{ marginBottom: 8 }} />
        <div style={{ fontSize: 11, color: '#5A7186', marginBottom: 4 }}>流程</div>
        <Select
          value={schedFlow}
          onChange={(v) => setSchedFlow(String(v ?? ''))}
          options={flows.map((f) => ({ value: f.id, label: f.name }))}
          size="small" style={{ width: '100%', marginBottom: 8 }}
        />
        <div style={{ fontSize: 11, color: '#5A7186', marginBottom: 4 }}>Cron（分 时 日 月 周）</div>
        <Input value={schedCron} onChange={setSchedCron} size="small" style={{ marginBottom: 6 }} />
        <Button size="small" variant="outline" block
          onClick={() => void api.previewCron(schedCron).then((r) => setCronPreview(r.nextRunAt)).catch((e) => setNotice(String(e)))}
        >预览下次执行</Button>
        {cronPreview && <div style={{ fontSize: 11, color: C.orange, margin: '4px 0' }}>{cronPreview}</div>}
        <Button size="small" theme="primary" block style={{ marginTop: 6 }} onClick={() => void handleCreateSchedule()}>创建定时任务</Button>

        <div style={{ borderTop: `1px solid ${C.pale}`, marginTop: 14, paddingTop: 10 }}>
          <div style={sectionTitle}>流程版本回滚</div>
          <Select
            value={rollbackFlow}
            onChange={(v) => setRollbackFlow(String(v ?? ''))}
            options={flows.map((f) => ({ value: f.id, label: `${f.name} (v${f.version})` }))}
            size="small" style={{ width: '100%', marginBottom: 8 }}
          />
          <Input
            type="number" value={String(rollbackVersion)}
            onChange={(v) => setRollbackVersion(Number(v) || 1)}
            size="small" style={{ marginBottom: 8 }}
          />
          <Button size="small" theme="warning" block onClick={() => void handleRollback()}>回滚（生成新版本）</Button>
        </div>
      </div>

      {/* 中：队列统计 + 任务列表 */}
      <div style={{ ...box, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <span style={sectionTitle}>任务队列</span>
          <Button size="small" variant="outline" onClick={() => void api.tickJobs().then(() => refresh()).catch((e) => setNotice(String(e)))}>
            手动触发 tick
          </Button>
        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          {Object.entries(stats).map(([k, v]) => (
            <div key={k} style={{ border: `1px solid ${C.pale}`, padding: '6px 12px', minWidth: 72 }}>
              <div style={{ fontSize: 11, color: STATUS_COLOR[k] ?? '#5A7186' }}>{k}</div>
              <div style={{ fontSize: 20, fontWeight: 600 }}>{v}</div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 11, color: '#5A7186', marginBottom: 6 }}>最近任务（{jobs.length}）</div>
        {jobs.map((j) => (
          <div key={j.id} style={{ borderBottom: `1px solid ${C.pale}`, padding: '8px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <code style={{ fontSize: 11 }}>{j.id.slice(0, 8)}</code>
              <span style={{ fontSize: 11, color: STATUS_COLOR[j.status] }}>{j.status}</span>
            </div>
            <div style={{ fontSize: 12, marginTop: 2 }}>
              {j.kind} · {j.refId.slice(0, 8)} · 尝试 {j.attempts}/{j.maxAttempts}
            </div>
            {j.error && <div style={{ fontSize: 11, color: '#B4472E', wordBreak: 'break-all' }}>{j.error}</div>}
            {j.resultRef && <div style={{ fontSize: 10, color: '#7C93A8' }}>result: {j.resultRef.slice(0, 8)}</div>}
          </div>
        ))}
      </div>

      {/* 右：定时任务列表 */}
      <div style={box}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <span style={sectionTitle}>定时列表</span>
          <Button size="small" variant="outline" onClick={() => void api.tickSchedules().then((r) => setNotice(`触发 ${r.fired} 个`)).catch((e) => setNotice(String(e)))}>
            扫描
          </Button>
        </div>
        {schedules.length === 0 && <div style={{ fontSize: 12, color: '#7C93A8' }}>暂无定时任务</div>}
        {schedules.map((s) => (
          <div key={s.id} style={{ border: `1px solid ${C.pale}`, padding: 8, marginBottom: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 13 }}>{s.name}</strong>
              <Tag>{s.enabled ? '启用' : '停用'}</Tag>
            </div>
            <div style={{ fontSize: 11, color: '#5A7186', marginTop: 4 }}>{s.cron} · {s.timezone}</div>
            <div style={{ fontSize: 10, color: '#7C93A8', marginTop: 2 }}>下次 {s.nextRunAt ?? '-'}</div>
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <Button size="small" variant="outline" onClick={() => void api.toggleSchedule(s.id, !s.enabled).then(refresh)}>
                {s.enabled ? '停用' : '启用'}
              </Button>
              <Button size="small" variant="outline" theme="danger" onClick={() => void api.deleteSchedule(s.id).then(refresh)}>删除</Button>
            </div>
          </div>
        ))}
        {notice && <div style={{ fontSize: 11, color: C.orange, marginTop: 10, wordBreak: 'break-all' }}>{notice}</div>}
      </div>
    </div>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return <span style={{ fontSize: 10, border: `1px solid ${C.pale}`, padding: '1px 6px', color: C.navy }}>{children}</span>;
}
