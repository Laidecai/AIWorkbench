/** 工具注册表加载与执行。builtin 含内置工具与文件解析；mcp 走真实 SDK（Phase 5）。 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { ROOT } from '../config.js';
import type { ToolDescriptor } from '@ai-workbench/shared';
import { parseFile } from '../files/parse.js';
import { callMcpTool } from '../mcp/client.js';

interface ToolRegistry {
  version: number;
  tools: ToolDescriptor[];
}

export function loadToolRegistry(): ToolRegistry {
  const data = JSON.parse(readFileSync(join(ROOT, 'config/tools.json'), 'utf8')) as ToolRegistry;
  const schema = JSON.parse(readFileSync(join(ROOT, 'config/schemas/tools.schema.json'), 'utf8'));
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const validate = ajv.compile(schema);
  if (!validate(data)) throw new Error(`config/tools.json 校验失败: ${ajv.errorsText(validate.errors)}`);
  return data;
}

export interface ToolResult {
  output: string;
  error?: string;
  meta?: Record<string, unknown>;
}

export async function executeTool(tool: ToolDescriptor, input: string, mock: boolean): Promise<ToolResult> {
  if (tool.driver === 'mcp') {
    // ref 格式: "<serverId>::<toolName>"；mock 只登记意图，不连进程。
    const [serverId, toolName] = tool.ref.split('::');
    if (mock) return { output: `[mock:mcp] ${tool.ref} <- ${input.slice(0, 120)}` };
    if (!serverId || !toolName) return { output: '', error: `MCP ref 格式错误（应为 server::tool）: ${tool.ref}` };
    try {
      const result = await callMcpTool(serverId, toolName, parseToolInput(input));
      return { output: JSON.stringify(result).slice(0, 4000), meta: { serverId, toolName } };
    } catch (e) {
      return { output: '', error: `MCP 调用失败: ${(e as Error).message.slice(0, 300)}` };
    }
  }

  if (mock) return { output: `[mock:tool:${tool.ref}] ${input.slice(0, 120)}` };

  switch (tool.ref) {
    case 'echo': return { output: input };
    case 'uppercase': return { output: input.toUpperCase() };
    case 'json-parse': {
      try {
        const obj = JSON.parse(input) as Record<string, unknown>;
        return { output: `keys: ${Object.keys(obj).join(', ') || '(empty)'}` };
      } catch (e) {
        return { output: '', error: `JSON 解析失败: ${(e as Error).message}` };
      }
    }
    // 文件解析：input 为文件路径，或 JSON {"path": "...", "ocrLang": "chi_sim"}
    case 'file-parse': {
      try {
        const opts = parseToolInput(input);
        const path = String(opts.path ?? input).trim();
        const result = await parseFile(path, { ocrLang: opts.ocrLang ? String(opts.ocrLang) : undefined });
        return {
          output: result.text.slice(0, 8000),
          meta: { kind: result.kind, bytes: result.bytes, ...result.meta },
        };
      } catch (e) {
        return { output: '', error: `文件解析失败: ${(e as Error).message.slice(0, 300)}` };
      }
    }
    default: return { output: '', error: `未实现的内置工具: ${tool.ref}` };
  }
}

/** input 可能是 JSON 对象字符串，也可能是纯文本路径。 */
function parseToolInput(input: string): Record<string, unknown> {
  try {
    const v = JSON.parse(input) as unknown;
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* 非 JSON，按纯文本处理 */ }
  return { input };
}
