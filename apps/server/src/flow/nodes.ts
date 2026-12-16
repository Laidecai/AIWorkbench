/**
 * 五类节点执行器。统一输入输出：
 * - 输入上下文 Record<string, unknown>，节点可通过 {{nodeId}} 引用前序输出
 * - 输出字符串（写入 ctx[nodeId]）并追加事件
 * 安全：branch 表达式用受限比较解析，禁止 eval；push 密钥走 env，不入库。
 */
import type { FlowNode, FlowNodeConfig } from '@ai-workbench/shared';
import { search, loadDocumentsAsync } from './rag.js';
import { loadToolRegistry, executeTool } from './tools.js';

export interface NodeContext {
  [nodeId: string]: unknown;
}

export interface NodeResult {
  output: string;
  branchTaken?: 'true' | 'false';
  error?: string;
  meta?: Record<string, unknown>;
}

/** 把 {{nodeId}} 替换为前序节点输出；未找到则保留原样。 */
export function interpolate(template: string, ctx: NodeContext): string {
  return template.replace(/\{\{([a-zA-Z0-9_-]+)\}\}/g, (m, id: string) => {
    const v = ctx[id];
    return v === undefined ? m : typeof v === 'string' ? v : JSON.stringify(v);
  });
}

/** 受限条件解析：仅支持 value op literal，op ∈ == != > < >= <= contains。 */
export function evaluateCondition(expression: string, ctx: NodeContext): boolean {
  const ops = ['contains', '>=', '<=', '!=', '==', '>', '<'] as const;
  const expr = interpolate(expression.trim(), ctx);
  for (const op of ops) {
    const i = expr.indexOf(op);
    if (i < 0) continue;
    const left = expr.slice(0, i).trim();
    const right = expr.slice(i + op.length).trim().replace(/^['"]|['"]$/g, '');
    const l = Number(left);
    const r = Number(right);
    const numeric = !Number.isNaN(l) && !Number.isNaN(r);
    switch (op) {
      case '==': return numeric ? l === r : left === right;
      case '!=': return numeric ? l !== r : left !== right;
      case '>': return numeric && l > r;
      case '<': return numeric && l < r;
      case '>=': return numeric && l >= r;
      case '<=': return numeric && l <= r;
      case 'contains': return left.includes(right);
    }
  }
  return Boolean(expr);
}

export async function executeNode(
  node: FlowNode,
  ctx: NodeContext,
  options: { mock: boolean },
): Promise<NodeResult> {
  const cfg = node.config as FlowNodeConfig;
  switch (cfg.type) {
    case 'llm': {
      const prompt = interpolate(cfg.prompt, ctx);
      // LLM 节点的真实调用由 harness/provider 层承担；此处按 mock 返回可预测结果。
      const output = options.mock
        ? `[mock:llm] ${prompt.slice(0, 120)}`
        : `[llm:${cfg.harnessId ?? 'default'}] ${prompt.slice(0, 120)}`;
      return { output, meta: { harnessId: cfg.harnessId ?? null, model: cfg.model ?? null } };
    }
    case 'branch': {
      const taken = evaluateCondition(cfg.expression, ctx) ? 'true' : 'false';
      return { output: `分支: ${taken}`, branchTaken: taken, meta: { expression: cfg.expression } };
    }
    case 'tool': {
      const input = interpolate(cfg.input ?? '', ctx);
      const registry = loadToolRegistry();
      const tool = registry.tools.find((t) => t.id === cfg.toolId);
      if (!tool) return { output: '', error: `未知工具: ${cfg.toolId}` };
      const result = await executeTool(tool, input, options.mock);
      return { output: result.output, error: result.error, meta: { toolId: tool.id, driver: tool.driver } };
    }
    case 'rag': {
      const query = interpolate(cfg.query, ctx);
      // 知识库含 JSON + PDF/Excel/图片（异步解析），mock 模式不读真实文件
      const docs = await loadDocumentsAsync('knowledge', options.mock);
      const hits = search(query, { topK: cfg.topK ?? 3, docs });
      const output = hits.length
        ? hits.map((h, i) => `[${i + 1}] ${h.title} (${h.score}) ${h.excerpt}`).join('\n')
        : '未检索到相关文档';
      return { output, meta: { query, topK: cfg.topK ?? 3, hits: hits.length } };
    }
    case 'push': {
      const message = interpolate(cfg.message ?? '', ctx);
      // 密钥从 env 读取，名称由渠道推导；绝不写入事件或流程定义。
      const envKey = `PUSH_${cfg.channel.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_WEBHOOK`;
      const configured = Boolean(process.env[envKey]);
      const status = options.mock || !configured ? 'mock' : 'configured';
      return {
        output: `[${status}:push] ${cfg.channel} · ${message.slice(0, 120)}`,
        meta: { channel: cfg.channel, template: cfg.template ?? null, status, envKey },
      };
    }
  }
}
