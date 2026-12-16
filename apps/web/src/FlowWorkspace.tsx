import { useCallback, useEffect, useState } from 'react';
import type {
  FlowDefinition, FlowNodeType, FlowRunState, StoredRunEvent, ToolDescriptor,
} from '@ai-workbench/shared';
import { api } from './api';
import FlowPanel from './FlowPanel';
import FlowCanvas from './FlowCanvas';
import EventLog from './EventLog';

const C = { navy: '#2B4C6F', orange: '#C0714A', cream: '#FBF9F6', pale: '#E3ECF4' };

const DEFAULT_FLOW: FlowDefinition = {
  version: 1,
  name: '新流程',
  nodes: [
    { id: 'n1', label: '起始 LLM', config: { type: 'llm', prompt: '分析任务：{{input}}' }, position: { x: 160, y: 20 } },
    { id: 'n2', label: '检索知识库', config: { type: 'rag', query: '流程引擎', topK: 3 }, position: { x: 160, y: 160 } },
    { id: 'n3', label: '条件分支', config: { type: 'branch', expression: '{{n2}} contains 流程' }, position: { x: 160, y: 300 } },
  ],
  edges: [
    { id: 'e1', source: 'n1', target: 'n2' },
    { id: 'e2', source: 'n2', target: 'n3' },
  ],
};

interface FlowSummary { id: string; name: string; version: number }

export default function FlowWorkspace() {
  const [flows, setFlows] = useState<FlowSummary[]>([]);
  const [definition, setDefinition] = useState<FlowDefinition | null>(null);
  const [runState, setRunState] = useState<FlowRunState | null>(null);
  const [events, setEvents] = useState<StoredRunEvent[]>([]);
  const [notice, setNotice] = useState('');
  const [tools, setTools] = useState<ToolDescriptor[]>([]);
  const [mcpServers, setMcpServers] = useState<Array<{ id: string; name: string; enabled: boolean }>>([]);

  const loadFlows = useCallback(async () => {
    try {
      const r = await api.listFlows();
      setFlows(r.flows.map((f) => ({ id: f.id, name: f.name, version: f.version })));
    } catch (e) { setNotice(String(e)); }
  }, []);

  useEffect(() => {
    void loadFlows();
    api.tools().then((r) => setTools(r.tools)).catch(() => {});
    api.mcpServers().then((r) => setMcpServers(r.servers)).catch(() => {});
  }, [loadFlows]);

  const handleLoad = async (id: string) => {
    try {
      const r = await api.listFlows();
      const f = r.flows.find((x) => x.id === id);
      if (f) {
        setDefinition(f.definition);
        setNotice(`已载入 ${f.name} v${f.version}`);
      }
    } catch (e) { setNotice(String(e)); }
  };

  const handleNew = () => {
    setDefinition({ ...DEFAULT_FLOW, nodes: DEFAULT_FLOW.nodes.map((n) => ({ ...n })), edges: [...DEFAULT_FLOW.edges] });
    setRunState(null);
    setEvents([]);
    setNotice('新流程（未保存）');
  };

  const handleAddNode = (type: FlowNodeType) => {
    if (!definition) return;
    const id = `n${Date.now().toString(36)}`;
    const configByType: Record<FlowNodeType, FlowDefinition['nodes'][number]['config']> = {
      llm: { type: 'llm', prompt: '输入提示词' },
      branch: { type: 'branch', expression: '{{n1}} contains 关键词' },
      tool: { type: 'tool', toolId: 'echo', input: '{{n1}}' },
      rag: { type: 'rag', query: '检索关键词', topK: 3 },
      push: { type: 'push', channel: 'feishu', message: '{{n1}}' },
    };
    setDefinition({
      ...definition,
      nodes: [...definition.nodes, {
        id, label: `${type} 节点`, config: configByType[type],
        position: { x: 160, y: 80 + definition.nodes.length * 120 },
      }],
    });
    setNotice(`已添加 ${type} 节点`);
  };

  const handleSave = async () => {
    if (!definition) return;
    try {
      const r = await api.saveFlow(definition);
      setDefinition({ ...definition, id: r.id });
      await loadFlows();
      setNotice(`已保存 v${r.version}`);
    } catch (e) { setNotice(String(e)); }
  };

  const handleRun = async () => {
    if (!definition) return;
    try {
      const r = await api.runFlow(definition);
      setRunState(r);
      const detail = await api.getFlowRun(r.runId);
      setEvents(detail.events);
      setNotice(`执行完成：${r.status}`);
    } catch (e) { setNotice(String(e)); }
  };

  const handleImport = (text: string) => {
    try {
      const parsed = JSON.parse(text) as FlowDefinition;
      setDefinition(parsed);
      setNotice('JSON 已载入（校验在执行/保存时完成）');
    } catch (e) { setNotice(`JSON 解析失败: ${String(e)}`); }
  };

  const box = { background: '#FFFFFF', border: `1px solid ${C.pale}` };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr 320px', gap: 12, padding: 16, height: 'calc(100vh - 96px)' }}>
      <div style={box}>
        <FlowPanel
          flows={flows} definition={definition} tools={tools} mcpServers={mcpServers} notice={notice}
          onLoad={(id) => void handleLoad(id)}
          onNew={handleNew}
          onRename={(name) => definition && setDefinition({ ...definition, name })}
          onAddNode={handleAddNode}
          onSave={() => void handleSave()}
          onRun={() => void handleRun()}
          onExport={() => {
            if (definition?.id) window.open(api.exportUrl(definition.id), '_blank');
            else setNotice('请先保存流程再导出');
          }}
          onImport={handleImport}
        />
      </div>
      <div style={{ ...box, minWidth: 0 }}>
        <FlowCanvas
          definition={definition}
          runState={runState}
          onNodesChange={(nodes) => {
            if (!definition) return;
            setDefinition({
              ...definition,
              nodes: definition.nodes.map((n) => {
                const moved = nodes.find((x) => x.id === n.id);
                return moved ? { ...n, position: { x: moved.position.x, y: moved.position.y } } : n;
              }),
            });
          }}
        />
      </div>
      <div style={box}><EventLog events={events} /></div>
    </div>
  );
}
