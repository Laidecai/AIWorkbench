/**
 * 流程执行引擎：拓扑遍历 + 分支跳过 + 上下文传递 + 事件溯源。
 * - 节点输出写入 ctx[nodeId]，后续节点用 {{nodeId}} 引用
 * - branch 节点只执行被选中 handle 的下游，另一分支及其独占子孙跳过
 * - 每个节点状态追加到 flow_events（复用 run_events 表，run_id = flowRunId）
 * - mock 模式下不发起任何真实网络/进程调用
 */
import { randomUUID } from 'node:crypto';
import type { FlowDefinition, FlowNode, FlowRunState, FlowRunStep } from '@ai-workbench/shared';
import { db } from '../db.js';
import { appendEvent } from '../events.js';
import { executeNode, type NodeContext } from './nodes.js';
import { isMockMode } from '../providers/chat.js';

function now(): string {
  return new Date().toISOString();
}

/** 拓扑排序；存在环时返回 null。 */
export function topoSort(flow: FlowDefinition): FlowNode[] | null {
  const indegree = new Map<string, number>();
  const out = new Map<string, string[]>();
  for (const n of flow.nodes) {
    indegree.set(n.id, 0);
    out.set(n.id, []);
  }
  for (const e of flow.edges) {
    if (!indegree.has(e.source) || !indegree.has(e.target)) continue;
    indegree.set(e.target, (indegree.get(e.target) ?? 0) + 1);
    out.get(e.source)?.push(e.target);
  }
  const queue = [...indegree.entries()].filter(([, d]) => d === 0).map(([id]) => id);
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const next of out.get(id) ?? []) {
      const d = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, d);
      if (d === 0) queue.push(next);
    }
  }
  if (order.length !== flow.nodes.length) return null;
  const byId = new Map(flow.nodes.map((n) => [n.id, n]));
  return order.map((id) => byId.get(id)!);
}

/** 从某节点出发，收集只经指定 handle 可达的后代（用于跳过未选中分支）。 */
function reachableVia(flow: FlowDefinition, start: string, handle?: 'true' | 'false'): Set<string> {
  const seen = new Set<string>();
  const queue = [start];
  // 第一步按 handle 过滤；之后普通边全跟。
  let first = true;
  while (queue.length) {
    const cur = queue.shift()!;
    for (const e of flow.edges) {
      if (e.source !== cur) continue;
      if (first && handle && e.sourceHandle && e.sourceHandle !== handle) continue;
      if (!seen.has(e.target)) {
        seen.add(e.target);
        queue.push(e.target);
      }
    }
    first = false;
  }
  return seen;
}

function createFlowRun(flowId: string): FlowRunState {
  const runId = randomUUID();
  const startedAt = now();
  db.prepare(
    `INSERT INTO flow_runs (id, flow_id, status, steps_json, started_at, finished_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(runId, flowId, 'running', '[]', startedAt, null);
  return { runId, flowId, status: 'running', steps: [], startedAt };
}

function saveFlowRun(state: FlowRunState): void {
  db.prepare(
    'UPDATE flow_runs SET status = ?, steps_json = ?, finished_at = ? WHERE id = ?',
  ).run(state.status, JSON.stringify(state.steps), state.finishedAt ?? null, state.runId);
}

export async function executeFlow(flow: FlowDefinition): Promise<FlowRunState> {
  const flowId = flow.id ?? flow.name;
  const state = createFlowRun(flowId);
  const ctx: NodeContext = {};
  const mock = isMockMode();
  const order = topoSort(flow);
  if (!order) {
    state.status = 'failed';
    state.finishedAt = now();
    state.steps.push({ nodeId: '-', nodeType: 'llm', status: 'failed', error: '流程存在环，无法执行' });
    saveFlowRun(state);
    appendEvent(state.runId, 'run/error', { kind: 'flow-cycle', flowId });
    return state;
  }

  const skipped = new Set<string>();
  appendEvent(state.runId, 'run/start', { kind: 'flow-start', flowId, nodes: flow.nodes.length, mock });

  for (const node of order) {
    if (skipped.has(node.id)) {
      const step: FlowRunStep = { nodeId: node.id, nodeType: node.config.type, status: 'skipped' };
      state.steps.push(step);
      appendEvent(state.runId, 'node/start', { kind: 'flow-node-skipped', nodeId: node.id, nodeType: node.config.type });
      continue;
    }
    const step: FlowRunStep = { nodeId: node.id, nodeType: node.config.type, status: 'running' };
    state.steps.push(step);
    appendEvent(state.runId, 'node/start', { kind: 'flow-node-start', nodeId: node.id, nodeType: node.config.type, label: node.label });
    try {
      const result = await executeNode(node, ctx, { mock });
      if (result.error) throw new Error(result.error);
      ctx[node.id] = result.output;
      step.status = 'completed';
      step.output = result.output;
      step.branchTaken = result.branchTaken;
      appendEvent(state.runId, 'llm/result', {
        kind: 'flow-node-result', nodeId: node.id, nodeType: node.config.type,
        output: result.output, branchTaken: result.branchTaken, meta: result.meta,
      });

      // 分支节点：把未选中 handle 的独占后代标记为跳过。
      if (node.config.type === 'branch' && result.branchTaken) {
        const other = result.branchTaken === 'true' ? 'false' : 'true';
        const skipSet = reachableVia(flow, node.id, other);
        // 若某后代也可从选中分支到达，则不跳过（汇合点）。
        const keepSet = reachableVia(flow, node.id, result.branchTaken);
        for (const id of skipSet) if (!keepSet.has(id)) skipped.add(id);
      }
    } catch (e) {
      step.status = 'failed';
      step.error = (e as Error).message;
      state.status = 'failed';
      appendEvent(state.runId, 'run/error', { kind: 'flow-node-error', nodeId: node.id, message: step.error });
      break;
    }
  }

  if (state.status !== 'failed') state.status = 'completed';
  state.finishedAt = now();
  saveFlowRun(state);
  appendEvent(state.runId, state.status === 'completed' ? 'run/end' : 'run/error', {
    kind: 'flow-end', flowId, status: state.status,
  });
  return state;
}

export function getFlowRun(runId: string): FlowRunState | null {
  const row = db
    .prepare('SELECT id, flow_id, status, steps_json, started_at, finished_at FROM flow_runs WHERE id = ?')
    .get(runId) as {
    id: string; flow_id: string; status: string; steps_json: string; started_at: string; finished_at: string | null;
  } | undefined;
  if (!row) return null;
  return {
    runId: row.id,
    flowId: row.flow_id,
    status: row.status as FlowRunState['status'],
    steps: JSON.parse(row.steps_json) as FlowRunStep[],
    startedAt: row.started_at,
    finishedAt: row.finished_at ?? undefined,
  };
}
