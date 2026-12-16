import { Router } from 'express';
import { setProviderKey, envKeyForProvider } from '../providers/keys.js';
import { loadProviders } from '../config.js';

export const keysRouter = Router();

/** 列出可配置密钥的 provider（仅名称/envKey 与状态，不含密钥值）。 */
keysRouter.get('/providers', (_req, res) => {
  const providers = loadProviders()
    .filter((p) => p.enabled && envKeyForProvider(p.id))
    .map((p) => ({ id: p.id, name: p.name, envKey: p.envKey, configured: p.hasKey }));
  res.json({ providers });
});

/** 设置或删除密钥：body { key: string }，key 为空字符串表示删除。 */
keysRouter.put('/:id', (req, res) => {
  const id = req.params.id;
  if (typeof req.body?.key !== 'string') {
    return res.status(400).json({ error: 'key 必须是字符串（空字符串表示删除）' });
  }
  try {
    const result = setProviderKey(id, req.body.key);
    // 响应只含状态，绝不回显密钥值
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});
