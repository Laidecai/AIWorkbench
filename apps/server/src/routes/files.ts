import { Router } from 'express';
import { parseFile, safePath, type ParseOptions } from '../files/parse.js';
import { isMockMode } from '../providers/chat.js';

export const filesRouter = Router();

/** 解析工作区内的文件为文本（PDF / Excel / 图片 OCR）。 */
filesRouter.post('/parse', async (req, res) => {
  const path = typeof req.body?.path === 'string' ? req.body.path : '';
  if (!path) return res.status(400).json({ error: 'path 为必填项' });
  // 先做路径安全校验（含 mock 模式，避免误用绝对路径）
  try { safePath(path); } catch (e) {
    return res.status(400).json({ error: (e as Error).message });
  }
  const options: ParseOptions = {
    mock: isMockMode() || Boolean(req.body?.mock),
    ocrLang: typeof req.body?.ocrLang === 'string' ? req.body.ocrLang : undefined,
    maxBytes: Number(req.body?.maxBytes ?? 0) || undefined,
  };
  try {
    res.json(await parseFile(path, options));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});
