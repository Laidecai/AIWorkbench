/**
 * 最小 MCP server（仅用于验证 SDK 接入与调用记录）。
 * 暴露一个 echo 工具：把输入文本原样返回。
 * 用官方 @modelcontextprotocol/sdk 的 stdio server 实现。
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const server = new Server({ name: 'aiworkbench-echo', version: '0.1.0' }, {
  capabilities: { tools: {} },
});

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [{
    name: 'echo',
    description: '把输入文本原样返回（验证用）',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', description: '要回显的文本' } },
      required: ['text'],
    },
  }],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const text = String((request.params.arguments ?? {}).text ?? '');
  return { content: [{ type: 'text', text: `[echo-server] ${text}` }] };
});

await server.connect(new StdioServerTransport());
