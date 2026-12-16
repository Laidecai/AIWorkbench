/**
 * MCP server 客户端（官方 SDK，stdio transport）。
 * - 配置驱动：config/mcp-servers.json，env 只接受 ${ENV_VAR} 引用，从进程环境取真实值
 * - 短连接：每次调用新建连接、调用后关闭，避免长连接泄漏与状态污染
 * - 超时控制：每个 server 可配 timeoutMs
 * - 调用记录：每次 call 追加事件到 run_events（run_id = mcp:<server>:<tool>），含耗时与错误
 * - mock 模式由上层 tools.ts 拦截，本模块不发起任何进程
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ROOT } from '../config.js';
import { db } from '../db.js';

interface McpServer {
  id: string;
  name: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
  enabled?: boolean;
  timeoutMs?: number;
  notes?: string;
}

interface McpRegistry {
  version: number;
  servers: McpServer[];
}

export function loadMcpRegistry(): McpRegistry {
  const data = JSON.parse(readFileSync(join(ROOT, 'config/mcp-servers.json'), 'utf8')) as McpRegistry;
  const schema = JSON.parse(readFileSync(join(ROOT, 'config/schemas/mcp-servers.schema.json'), 'utf8'));
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const validate = ajv.compile(schema);
  if (!validate(data)) throw new Error(`config/mcp-servers.json 校验失败: ${ajv.errorsText(validate.errors)}`);
  return data;
}

/** 列出 server（脱敏，不含 env 值）。 */
export function listServers(): Array<{ id: string; name: string; enabled: boolean; command: string; toolCount?: number }> {
  return loadMcpRegistry().servers.map((s) => ({
    id: s.id, name: s.name, enabled: Boolean(s.enabled), command: s.command,
  }));
}

/** 解析 env 引用：${ENV_VAR} → 进程环境真实值；未设置则忽略该键（不写明文）。 */
function resolvedEnv(env: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = { ...process.env as Record<string, string> };
  for (const [key, ref] of Object.entries(env ?? {})) {
    const m = /^\$\{([A-Z][A-Z0-9_]*)\}$/.exec(ref);
    if (!m) continue; // schema 已强制格式，这里防御性跳过
    const value = process.env[m[1]];
    if (value) out[key] = value;
  }
  return out;
}

function getServer(id: string): McpServer {
  const server = loadMcpRegistry().servers.find((s) => s.id === id);
  if (!server) throw new Error(`MCP server 未配置: ${id}`);
  if (server.enabled === false) throw new Error(`MCP server 已禁用: ${id}`);
  return server;
}

function record(runId: string, type: string, payload: Record<string, unknown>): void {
  const seq = (db.prepare('SELECT COALESCE(MAX(seq),0)+1 AS n FROM run_events WHERE run_id=?').get(runId) as { n: number }).n;
  db.prepare('INSERT INTO run_events (run_id, seq, event_type, payload_json, created_at) VALUES (?,?,?,?,?)')
    .run(runId, seq, type, JSON.stringify({ ...payload, at: new Date().toISOString() }), new Date().toISOString());
}

/** 列出 server 暴露的工具（用于工具发现与面板展示）。 */
export async function listTools(serverId: string): Promise<Array<{ name: string; description?: string }>> {
  const server = getServer(serverId);
  const runId = `mcp:${serverId}:list`;
  const start = Date.now();
  const transport = new StdioClientTransport({
    command: server.command,
    args: server.args ?? [],
    env: resolvedEnv(server.env),
    cwd: ROOT,
  });
  const client = new Client({ name: 'aiworkbench', version: '0.1.0' });
  try {
    await client.connect(transport);
    const result = await client.listTools();
    const tools = (result.tools ?? []).map((t) => ({ name: t.name, description: t.description }));
    record(runId, 'run/end', { kind: 'mcp-list-tools', serverId, count: tools.length, durationMs: Date.now() - start });
    return tools;
  } catch (e) {
    record(runId, 'run/error', { kind: 'mcp-list-tools-error', serverId, message: (e as Error).message.slice(0, 300) });
    throw e;
  } finally {
    await client.close().catch(() => {});
  }
}

/** 调用 MCP 工具。args 为工具入参对象。 */
export async function callMcpTool(
  serverId: string,
  toolName: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const server = getServer(serverId);
  const runId = `mcp:${serverId}:${toolName}`;
  const start = Date.now();
  const transport = new StdioClientTransport({
    command: server.command,
    args: server.args ?? [],
    env: resolvedEnv(server.env),
    cwd: ROOT,
  });
  const client = new Client({ name: 'aiworkbench', version: '0.1.0' });
  record(runId, 'run/start', { kind: 'mcp-call', serverId, toolName, args });
  try {
    await client.connect(transport);
    const timeout = server.timeoutMs ?? 30000;
    const result = await Promise.race([
      client.callTool({ name: toolName, arguments: args }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`MCP 调用超时 ${timeout}ms`)), timeout)),
    ]);
    record(runId, 'llm/result', {
      kind: 'mcp-result', serverId, toolName, durationMs: Date.now() - start,
      isError: Boolean(result.isError), contentPreview: JSON.stringify(result.content).slice(0, 500),
    });
    return result.content;
  } catch (e) {
    record(runId, 'run/error', { kind: 'mcp-call-error', serverId, toolName, message: (e as Error).message.slice(0, 300) });
    throw e;
  } finally {
    await client.close().catch(() => {});
  }
}
