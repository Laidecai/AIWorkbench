import { useEffect, useMemo } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { OrchestrationState } from '@ai-workbench/shared';

const C = {
  navy: '#2B4C6F',
  orange: '#C0714A',
  cream: '#FBF9F6',
  pale: '#E3ECF4',
  ink: '#1F3548',
};

function RunNode({ data }: NodeProps) {
  const d = data as { label: string; objective: string; status: string };
  return (
    <div style={{ background: C.navy, color: C.cream, padding: '12px 16px', border: `1px solid ${C.navy}`, minWidth: 180 }}>
      <Handle type="source" position={Position.Bottom} style={{ background: C.orange }} />
      <div style={{ fontSize: 11, opacity: 0.8 }}>RUN · {d.status}</div>
      <div style={{ fontWeight: 600, marginTop: 4 }}>{d.label}</div>
      <div style={{ fontSize: 11, opacity: 0.85, marginTop: 4, maxWidth: 220 }}>{d.objective}</div>
    </div>
  );
}

function TaskNode({ data }: NodeProps) {
  const d = data as { label: string; status: string; spec: string };
  const done = d.status === 'completed';
  return (
    <div style={{ background: '#FFFFFF', border: `1px solid ${done ? C.orange : C.pale}`, padding: '10px 14px', minWidth: 170 }}>
      <Handle type="target" position={Position.Top} style={{ background: C.navy }} />
      <Handle type="source" position={Position.Bottom} style={{ background: C.navy }} />
      <div style={{ fontSize: 11, color: C.ink, opacity: 0.7 }}>TASK · {d.status}</div>
      <div style={{ fontWeight: 600, marginTop: 3, color: C.ink }}>{d.label}</div>
      <div style={{ fontSize: 11, color: '#5A7186', marginTop: 3, maxWidth: 210 }}>{d.spec}</div>
    </div>
  );
}

function WorkerNode({ data }: NodeProps) {
  const d = data as { label: string; status: string; mock: boolean; worktree: string | null };
  const ok = d.status === 'completed';
  return (
    <div style={{ background: C.cream, border: `1px solid ${ok ? C.orange : C.pale}`, padding: '10px 14px', minWidth: 160 }}>
      <Handle type="target" position={Position.Top} style={{ background: C.orange }} />
      <div style={{ fontSize: 11, color: C.ink, opacity: 0.7 }}>WORKER · {d.status}{d.mock ? ' · mock' : ''}</div>
      <div style={{ fontWeight: 600, marginTop: 3, color: C.ink }}>{d.label}</div>
      {d.worktree && <div style={{ fontSize: 10, color: '#7C93A8', marginTop: 3, maxWidth: 200, wordBreak: 'break-all' }}>{d.worktree}</div>}
    </div>
  );
}

const nodeTypes = { run: RunNode, task: TaskNode, worker: WorkerNode };

function buildGraph(state: OrchestrationState | null): { nodes: Node[]; edges: Edge[] } {
  if (!state) return { nodes: [], edges: [] };
  const nodes: Node[] = [{
    id: state.run.id, type: 'run', position: { x: 320, y: 20 },
    data: { label: 'Run', objective: state.run.objective, status: state.run.status },
  }];
  const edges: Edge[] = [];
  state.tasks.forEach((t, i) => {
    const tx = i * 240 + 20;
    nodes.push({
      id: t.id, type: 'task', position: { x: tx, y: 170 },
      data: { label: t.title, status: t.status, spec: t.spec },
    });
    edges.push({ id: `e-r-${t.id}`, source: state.run.id, target: t.id, style: { stroke: C.navy } });
    state.workers.filter((w) => w.taskId === t.id).forEach((w, j) => {
      nodes.push({
        id: w.id, type: 'worker', position: { x: tx + j * 20 - 10, y: 330 + j * 120 },
        data: { label: w.harnessId, status: w.status, mock: w.mock, worktree: w.worktreePath },
      });
      edges.push({ id: `e-t-${w.id}`, source: t.id, target: w.id, style: { stroke: C.orange } });
    });
  });
  return { nodes, edges };
}

export default function OrchestrationCanvas({ state }: { state: OrchestrationState | null }) {
  const graph = useMemo(() => buildGraph(state), [state]);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(graph.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(graph.edges);

  useEffect(() => {
    setNodes(graph.nodes);
    setEdges(graph.edges);
  }, [graph, setNodes, setEdges]);

  return (
    <div style={{ width: '100%', height: '100%', background: C.cream }}>
      {!state ? (
        <div style={{ padding: 40, color: '#7C93A8', textAlign: 'center', width: '100%', whiteSpace: 'nowrap' }}>
          创建 Run → 添加任务 → 派发到 Harness 后显示编排图
        </div>
      ) : (
        <ReactFlow
          nodes={nodes} edges={edges}
          onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes} fitView
        >
          <Background color={C.pale} gap={16} />
          <Controls />
        </ReactFlow>
      )}
    </div>
  );
}
