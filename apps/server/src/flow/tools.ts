/** 工具注册表加载与内置工具执行。MCP 工具当前只登记调用意图。 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { ROOT } from '../config.js';
import type { ToolDescriptor } from '@ai-workbench/shared';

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
}

export function executeTool(tool: ToolDescriptor, input: string, mock: boolean): ToolResult {
  if (tool.driver === 'mcp') {
    // 不发起真实连接，只返回调用意图；Phase 4 接入 MCP server 后替换此分支。
    return { output: `[mcp-intent] ${tool.ref} <- ${input.slice(0, 120)}`, error: undefined };
  }
  if (mock && tool.driver === 'builtin') {
    return { output: `[mock:tool:${tool.ref}] ${input.slice(0, 120)}` };
  }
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
    default: return { output: '', error: `未实现的内置工具: ${tool.ref}` };
  }
}
