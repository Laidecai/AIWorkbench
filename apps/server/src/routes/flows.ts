import { Router } from 'express';
import type { FlowDefinition } from '@ai-workbench/shared';
import { validateFlow } from '../flow/schema.js';
import { listFlows, getFlow, saveFlow, deleteFlow, listFlowVersions, getFlowVersion, rollbackFlow } from '../flow/store.js';
import { executeFlow, getFlowRun } from '../flow/engine.js';
import { getRunEvents } from '../events.js';
import { loadToolRegistry } from '../flow/tools.js';
import { search, loadDocumentsAsync } from '../flow/rag.js';
import { isMockMode } from '../providers/chat.js';

export const flowsRouter = Router();

flowsRouter.get('/', (_req, res) => {
  const flows = listFlows();
  res.json({ total: flows.length, flows });
});

flowsRouter.get('/:id', (req, res) => {
  const flow = getFlow(req.params.id);
  if (!flow) return res.status(404).json({ error: 'flow 不存在' });
  res.json(flow);
});

/** 保存流程（新建或更新，自动版本+1）。 */
flowsRouter.post('/', (req, res) => {
  const result = validateFlow(req.body);
  if (!result.ok) return res.status(400).json({ error: result.errors });
  try {
    res.status(201).json(saveFlow(req.body as FlowDefinition));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

flowsRouter.delete('/:id', (req, res) => {
  res.json({ deleted: deleteFlow(req.params.id) });
});

flowsRouter.get('/:id/versions', (req, res) => {
  res.json({ flowId: req.params.id, versions: listFlowVersions(req.params.id) });
});

/** 读取指定版本快照（不改动当前版本）。 */
flowsRouter.get('/:id/versions/:version', (req, res) => {
  const version = Number(req.params.version);
  const snapshot = getFlowVersion(req.params.id, version);
  if (!snapshot) return res.status(404).json({ error: '版本快照不存在' });
  res.json(snapshot);
});

/** 回滚：把历史快照作为新版本写回，版本链只增不减。 */
flowsRouter.post('/:id/rollback', (req, res) => {
  const version = Number(req.body?.version);
  if (!Number.isInteger(version)) return res.status(400).json({ error: 'version 必须为整数' });
  const result = rollbackFlow(req.params.id, version);
  if (!result) return res.status(404).json({ error: '流程或版本快照不存在' });
  res.json(result);
});

/** 导入流程定义（JSON 校验后保存，含 id 则覆盖）。 */
flowsRouter.post('/import', (req, res) => {
  const result = validateFlow(req.body);
  if (!result.ok) return res.status(400).json({ error: result.errors });
  try {
    res.status(201).json(saveFlow(req.body as FlowDefinition));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

/** 导出流程定义（纯 JSON，不含密钥）。 */
flowsRouter.get('/:id/export', (req, res) => {
  const flow = getFlow(req.params.id);
  if (!flow) return res.status(404).json({ error: 'flow 不存在' });
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  // HTTP 头必须是 ASCII：ASCII 安全名 + RFC 5987 编码的原始名，避免中文流程名报 ERR_INVALID_CHAR。
  const asciiName = flow.name.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40) || 'flow';
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${asciiName}.json"; filename*=UTF-8''${encodeURIComponent(flow.name)}.json`,
  );
  res.send(JSON.stringify(flow.definition, null, 2));
});

/** 执行流程（body 可直接给 definition，或用 saved flowId）。 */
flowsRouter.post('/:id/run', async (req, res) => {
  const saved = getFlow(req.params.id);
  const definition = (req.body?.definition as FlowDefinition | undefined) ?? saved?.definition;
  if (!definition) return res.status(404).json({ error: 'flow 不存在且未提供 definition' });
  const check = validateFlow(definition);
  if (!check.ok) return res.status(400).json({ error: check.errors });
  try {
    const state = await executeFlow(definition);
    res.status(201).json(state);
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

/** 直接执行临时流程定义（不保存）。 */
flowsRouter.post('/run', async (req, res) => {
  const check = validateFlow(req.body);
  if (!check.ok) return res.status(400).json({ error: check.errors });
  try {
    res.status(201).json(await executeFlow(req.body as FlowDefinition));
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

flowsRouter.get('/runs/:runId', (req, res) => {
  const state = getFlowRun(req.params.runId);
  if (!state) return res.status(404).json({ error: 'flow run 不存在' });
  const events = getRunEvents(req.params.runId);
  res.json({ ...state, events });
});

/** 工具注册表（供前端节点面板展示）。 */
flowsRouter.get('/meta/tools', (_req, res) => {
  res.json(loadToolRegistry());
});

/** RAG 检索（供前端调试与节点配置预览）。 */
flowsRouter.get('/meta/rag', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const topK = Number(req.query.topK ?? 3);
  const docs = await loadDocumentsAsync('knowledge', isMockMode());
  res.json({ query: q, documents: docs.length, hits: q ? search(q, { topK, docs }) : [] });
});
