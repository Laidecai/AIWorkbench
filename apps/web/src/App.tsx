import { useCallback, useEffect, useState } from 'react';
import { Button, Input, Tag } from 'tdesign-react';
import type {
  DiscoveredHarness, OrchestrationState, StoredRunEvent,
} from '@ai-workbench/shared';
import { api } from './api';
import HarnessPanel from './HarnessPanel';
import OrchestrationCanvas from './OrchestrationCanvas';
import EventLog from './EventLog';
import FlowWorkspace from './FlowWorkspace';
import OpsWorkspace from './OpsWorkspace';
import OpsDashboard from './OpsDashboard';

const C = { navy: '#2B4C6F', orange: '#C0714A', cream: '#FBF9F6', pale: '#E3ECF4', ink: '#1F3548' };

export default function App() {
  const [harnesses, setHarnesses] = useState<DiscoveredHarness[]>([]);
  const [selectedHarness, setSelectedHarness] = useState<string | null>(null);
  const [objective, setObjective] = useState('并行审查：同一任务交给多个 agent');
  const [taskTitle, setTaskTitle] = useState('任务 1');
  const [taskSpec, setTaskSpec] = useState('检查项目结构并给出改进建议');
  const [runId, setRunId] = useState<string | null>(null);
  const [state, setState] = useState<OrchestrationState | null>(null);
  const [events, setEvents] = useState<StoredRunEvent[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'orchestration' | 'flow' | 'ops'>('orchestration');
  const [opsSub, setOpsSub] = useState<'tasks' | 'dashboard'>('dashboard');

  const loadHarness = useCallback(async () => {
    try {
      const h = await api.harness();
      setHarnesses(h.harnesses);
      setError('');
    } catch (e) {
      setError(`后端未连接：${String(e)}`);
    }
  }, []);

  const refreshRun = useCallback(async (id: string) => {
    try {
      const [s, ev] = await Promise.all([api.getRun(id), api.getEvents(id)]);
      setState(s);
      setEvents([...ev.events, ...ev.workerEvents]);
    } catch (e) {
      setNotice(String(e));
    }
  }, []);

  useEffect(() => {
    void loadHarness();
    // 恢复现场：启动时载入最近一条 Run。
    api.listRuns()
      .then((r) => { if (r.runs.length > 0) setRunId(r.runs[0].id); })
      .catch(() => { /* 后端未起时忽略，loadHarness 已提示 */ });
  }, [loadHarness]);
  useEffect(() => {
    if (!runId) return;
    void refreshRun(runId);
    const timer = window.setInterval(() => void refreshRun(runId), 3000);
    return () => window.clearInterval(timer);
  }, [runId, refreshRun]);

  const handleCreateRun = async () => {
    try {
      const r = await api.createRun(objective.trim() || '未命名 Run');
      setRunId(r.id);
      setNotice(`Run 已创建：${r.id.slice(0, 8)}`);
      await refreshRun(r.id);
    } catch (e) { setNotice(String(e)); }
  };

  const handleAddTask = async () => {
    if (!runId) return setNotice('请先创建 Run');
    try {
      await api.createTask(runId, taskTitle.trim(), taskSpec.trim());
      setNotice('任务已添加');
      await refreshRun(runId);
    } catch (e) { setNotice(String(e)); }
  };

  const handleDispatch = async () => {
    if (!runId) return setNotice('请先创建 Run');
    if (!selectedHarness) return setNotice('请先选择 Harness');
    const pending = state?.tasks.find((t) => t.status === 'pending');
    if (!pending) return setNotice('没有待派发的任务');
    try {
      await api.startWorker(runId, pending.id, selectedHarness);
      setNotice(`已派发到 ${selectedHarness}`);
      await refreshRun(runId);
    } catch (e) { setNotice(String(e)); }
  };

  const box: React.CSSProperties = { background: '#FFFFFF', border: `1px solid ${C.pale}` };

  return (
    <div style={{ minHeight: '100vh', background: C.cream, color: C.ink }}>
      <div style={{ background: C.navy, color: C.cream, padding: '0 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <h2 style={{ margin: 0, lineHeight: '60px', fontSize: 18 }}>AI Workbench</h2>
          <div style={{ display: 'flex', gap: 4 }}>
            {([
              ['orchestration', '并行编排'],
              ['flow', '流程节点'],
              ['ops', '运维'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setMode(key)}
                style={{
                  background: mode === key ? C.cream : 'transparent',
                  color: mode === key ? C.navy : C.cream,
                  border: `1px solid ${C.cream}`, borderBottom: 'none',
                  padding: '6px 14px', cursor: 'pointer', fontSize: 13,
                }}
              >{label}</button>
            ))}
          </div>
        </div>
        <div style={{ fontSize: 12 }}>
          {error ? <Tag theme="danger">{error}</Tag> : <Tag theme="success">API 在线</Tag>}
          <Button size="small" variant="outline" theme="primary" style={{ marginLeft: 12, borderColor: C.cream }} onClick={() => void loadHarness()}>
            刷新 Harness
          </Button>
        </div>
      </div>

      {mode === 'ops' ? (
        <>
          <div style={{ display: 'flex', gap: 4, padding: '8px 16px 0' }}>
            {([['tasks', '任务调度'], ['dashboard', '指标与告警']] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setOpsSub(key)}
                style={{
                  background: opsSub === key ? '#FFFFFF' : 'transparent',
                  border: `1px solid ${C.pale}`, borderBottom: 'none',
                  padding: '6px 14px', cursor: 'pointer', fontSize: 12,
                  color: opsSub === key ? C.navy : '#7C93A8',
                }}
              >{label}</button>
            ))}
          </div>
          {opsSub === 'dashboard' ? <OpsDashboard /> : <OpsWorkspace />}
        </>
      ) : mode === 'flow' ? <FlowWorkspace /> : (
      <>
      <div style={{ padding: 16, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', borderBottom: `1px solid ${C.pale}` }}>
        <div>
          <div style={{ fontSize: 11, color: '#5A7186', marginBottom: 4 }}>目标</div>
          <Input value={objective} onChange={setObjective} style={{ width: 280 }} />
        </div>
        <Button theme="primary" onClick={() => void handleCreateRun()}>创建 Run</Button>
        <div style={{ width: 1, height: 32, background: C.pale, margin: '0 8px' }} />
        <div>
          <div style={{ fontSize: 11, color: '#5A7186', marginBottom: 4 }}>任务名</div>
          <Input value={taskTitle} onChange={setTaskTitle} style={{ width: 130 }} />
        </div>
        <div>
          <div style={{ fontSize: 11, color: '#5A7186', marginBottom: 4 }}>任务描述</div>
          <Input value={taskSpec} onChange={setTaskSpec} style={{ width: 260 }} />
        </div>
        <Button variant="outline" onClick={() => void handleAddTask()} disabled={!runId}>添加任务</Button>
        <Button theme="warning" onClick={() => void handleDispatch()} disabled={!runId || !selectedHarness}>派发到 Harness</Button>
        {notice && <span style={{ fontSize: 12, color: C.orange }}>{notice}</span>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr 320px', gap: 12, padding: 16, height: 'calc(100vh - 130px)' }}>
        <div style={box}>
          <HarnessPanel
            harnesses={harnesses}
            selected={selectedHarness}
            onSelect={setSelectedHarness}
            onKeySaved={loadHarness}
          />
        </div>
        <div style={{ ...box, minWidth: 0 }}><OrchestrationCanvas state={state} /></div>
        <div style={box}><EventLog events={events} /></div>
      </div>
      </>
      )}
    </div>
  );
}
