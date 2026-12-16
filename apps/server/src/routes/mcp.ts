import { Router } from 'express';
import { listServers, listTools, callMcpTool } from '../mcp/client.js';
import { getRunEvents } from '../events.js';

export const mcpRouter = Router();

/** MCP server 列表（脱敏，不含 env 值）。 */
mcpRouter.get('/servers', (_req, res) => {
  res.json({ servers: listServers() });
});

/** 工具发现：列出某 server 暴露的工具。 */
mcpRouter.get('/servers/:id/tools', async (req, res) => {
  try {
    const tools = await listTools(req.params.id);
    res.json({ serverId: req.params.id, tools });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

/** 直接调用 MCP 工具（不经流程），便于调试。 */
mcpRouter.post('/call', async (req, res) => {
  const serverId = typeof req.body?.serverId === 'string' ? req.body.serverId : '';
  const toolName = typeof req.body?.toolName === 'string' ? req.body.toolName : '';
  if (!serverId || !toolName) return res.status(400).json({ error: 'serverId 与 toolName 为必填项' });
  const args = req.body?.args && typeof req.body.args === 'object' ? req.body.args : {};
  try {
    const result = await callMcpTool(serverId, toolName, args);
    res.json({ result, events: getRunEvents(`mcp:${serverId}:${toolName}`) });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

/** 调用记录回放。 */
mcpRouter.get('/calls/:serverId/:toolName', (req, res) => {
  res.json({ events: getRunEvents(`mcp:${req.params.serverId}:${req.params.toolName}`) });
});
