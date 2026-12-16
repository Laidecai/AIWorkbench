import { useEffect, useMemo } from 'react';
import {
  ReactFlow, Background, Controls, Handle, Position,
  useNodesState, useEdgesState, type Node, type Edge, type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { FlowDefinition, FlowNodeType, FlowRunState } from '@ai-workbench/shared';

const C = { navy: '#2B4C6F', orange: '#C0714A', cream: '#FBF9F6', pale: '#E3ECF4', ink: '#1F3548' };

const TYPE_LABEL: Record<FlowNodeType, string> = {
  llm: 'LLM', branch: '分支', tool: '工具', rag: 'RAG', push: '推送',
};
const TYPE_COLOR: Record<FlowNodeType, string> = {
  llm: C.navy, branch: C.orange, tool: '#5A7186', rag: '#3F7D6E', push: '#8A5A8C',
};

function FlowNodeCard({ data, selected }: NodeProps) {
  const d = data as {
    label: string; type: FlowNodeType; detail: string; status?: string; output?: string;
  };
  const color = TYPE_COLOR[d.type] ?? C.navy;
  const ok = d.status === 'completed';
  return (
    <div style={{
      background: '#FFFFFF',
      border: `2px solid ${selected ? C.orange : ok ? color : C.pale}`,
      padding: '10px 14px', minWidth: 170, maxWidth: 240,
    }}>
      <Handle type="target" position={Position.Top} style={{ background: color }} />
      <div style={{ fontSize: 10, color, fontWeight: 600 }}>{TYPE_LABEL[d.type]}</div>
      <div style={{ fontWeight: 600, marginTop: 3, color: C.ink }}>{d.label}</div>
      <div style={{ fontSize: 11, color: '#5A7186', marginTop: 3, wordBreak: 'break-all' }}>{d.detail}</div>
      {d.status && (
        <div style={{ fontSize: 10, marginTop: 5, color: ok ? C.orange : d.status === 'failed' ? '#B4472E' : '#7C93A8' }}>
          {d.status}{d.output ? ` · ${d.output.slice(0, 40)}` : ''}
        </div>
      )}
      <Handle type="source" position={Position.Bottom} style={{ background: color }} id="true" />
      {d.type === 'branch' && <Handle type="source" position={Position.Right} style={{ background: C.orange }} id="false" />}
    </div>
  );
}

const nodeTypes = { flowNode: FlowNodeCard };

function nodeDetail(type: FlowNodeType, cfg: Record<string, unknown>): string {
  switch (type) {
    case 'llm': return String(cfg.prompt ?? '').slice(0, 60);
    case 'branch': return String(cfg.expression ?? '').slice(0, 60);
    case 'tool': return `toolId: ${String(cfg.toolId ?? '')}`;
    case 'rag': return `query: ${String(cfg.query ?? '')}`;
    case 'push': return `channel: ${String(cfg.channel ?? '')}`;
  }
}

interface Props {
  definition: FlowDefinition | null;
  runState: FlowRunState | null;
  onNodesChange?: (nodes: Node[]) => void;
}

export default function FlowCanvas({ definition, runState, onNodesChange }: Props) {
  const graph = useMemo(() => {
    if (!definition) return { nodes: [] as Node[], edges: [] as Edge[] };
    const stepBy = new Map((runState?.steps ?? []).map((s) => [s.nodeId, s]));
    const nodes: Node[] = definition.nodes.map((n) => {
      const step = stepBy.get(n.id);
      return {
        id: n.id,
        type: 'flowNode',
        position: n.position ?? { x: 120, y: 60 },
        data: {
          label: n.label,
          type: n.config.type,
          detail: nodeDetail(n.config.type, n.config as Record<string, unknown>),
          status: step?.status,
          output: step?.output ?? step?.error,
        },
      };
    });
    const edges: Edge[] = definition.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? (definition.nodes.find((n) => n.id === e.source)?.config.type === 'branch' ? 'true' : undefined),
      label: e.sourceHandle === 'false' ? '否' : e.sourceHandle === 'true' ? '是' : undefined,
      style: { stroke: e.sourceHandle === 'false' ? C.orange : C.navy },
    }));
    return { nodes, edges };
  }, [definition, runState]);

  const [nodes, setNodes, internalOnNodesChange] = useNodesState<Node>(graph.nodes);
  const [edges, setEdges, internalOnEdgesChange] = useEdgesState<Edge>(graph.edges);

  useEffect(() => {
    setNodes(graph.nodes);
    setEdges(graph.edges);
  }, [graph, setNodes, setEdges]);

  // 拖动结束后把位置同步回定义（供保存）。
  const handleNodeDragStop = (_e: MouseEvent | TouchEvent, node: Node) => {
    onNodesChange?.(nodes.map((n) => n.id === node.id ? { ...n, position: node.position } : n));
  };

  return (
    <div style={{ width: '100%', height: '100%', background: C.cream }}>
      {!definition ? (
        <div style={{ padding: 40, color: '#7C93A8', textAlign: 'center', width: '100%' }}>
          从左侧选择示例流程，或导入 JSON 开始编排
        </div>
      ) : (
        <ReactFlow
          nodes={nodes} edges={edges}
          onNodesChange={internalOnNodesChange} onEdgesChange={internalOnEdgesChange}
          onNodeDragStop={handleNodeDragStop}
          nodeTypes={nodeTypes} fitView
        >
          <Background color={C.pale} gap={16} />
          <Controls />
        </ReactFlow>
      )}
    </div>
  );
}
