/**
 * 文件解析：PDF / Excel / 图片(OCR) → 文本。
 * 安全边界：
 * - 路径必须在 ROOT 内（禁止 ../ 穿越与绝对路径外部访问）
 * - 单文件大小上限（默认 20MB），防止内存打爆
 * - 加密 PDF 如实报错（空口令可试，AES 打开口令不尝试绕过）
 * - mock 模式只返回意图，不读真实文件、不下载 OCR 语言包
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, isAbsolute, join, normalize, relative, resolve } from 'node:path';
import { ROOT } from '../config.js';

const MAX_BYTES = 20 * 1024 * 1024;

export interface ParseResult {
  text: string;
  kind: 'pdf' | 'excel' | 'image' | 'unknown';
  bytes: number;
  meta: Record<string, unknown>;
}

export interface ParseOptions {
  mock?: boolean;
  ocrLang?: string;
  maxBytes?: number;
}

/** 解析路径：相对 ROOT，禁止越界。 */
export function safePath(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('文件路径为空');
  const abs = isAbsolute(trimmed) ? resolve(trimmed) : resolve(ROOT, trimmed);
  const rel = relative(ROOT, abs);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`路径越界：${trimmed} 不在工作区 ${ROOT} 内`);
  }
  return abs;
}

function assertFile(path: string, maxBytes: number): { buf: Buffer; bytes: number } {
  if (!existsSync(path)) throw new Error(`文件不存在: ${path}`);
  const stat = statSync(path);
  if (!stat.isFile()) throw new Error(`不是文件: ${path}`);
  if (stat.size > maxBytes) throw new Error(`文件过大: ${stat.size} 字节 > 上限 ${maxBytes}`);
  return { buf: readFileSync(path), bytes: stat.size };
}

/** PDF 文本提取。pdf-parse v2 用 PDFParse 类；加密文档会抛错，如实上抛不绕过。 */
async function parsePdf(buf: Buffer): Promise<{ text: string; meta: Record<string, unknown> }> {
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: buf });
  try {
    const data = await parser.getText();
    return {
      text: typeof data.text === 'string' ? data.text : '',
      meta: { pages: data.pages?.length ?? null },
    };
  } finally {
    await parser.destroy();
  }
}

/** Excel 文本提取：每个 sheet 输出前 N 行，TSV 形式。 */
async function parseExcel(buf: Buffer): Promise<{ text: string; meta: Record<string, unknown> }> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(buf, { type: 'buffer' });
  const chunks: string[] = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
    const sample = rows.slice(0, 200).map((r) => r.map((c) => String(c ?? '')).join('\t'));
    chunks.push(`[Sheet: ${name}]\n${sample.join('\n')}`);
  }
  return { text: chunks.join('\n\n'), meta: { sheets: wb.SheetNames } };
}

/** 扩展名归一化为解析类别。 */
function normalizeKind(ext: string): ParseResult['kind'] {
  if (ext === '.pdf') return 'pdf';
  if (['.xls', '.xlsx', '.csv'].includes(ext)) return 'excel';
  if (['.png', '.jpg', '.jpeg', '.webp', '.bmp'].includes(ext)) return 'image';
  return 'unknown';
}

/** 图片 OCR：按需加载 tesseract 与语言包；未安装语言包时给出明确指引。 */
async function parseImage(buf: Buffer, lang: string): Promise<{ text: string; meta: Record<string, unknown> }> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(lang, 1, { logger: () => {} });
  try {
    const { data } = await worker.recognize(buf);
    return { text: data.text ?? '', meta: { lang, confidence: data.confidence ?? null } };
  } finally {
    await worker.terminate();
  }
}

export async function parseFile(input: string, options: ParseOptions = {}): Promise<ParseResult> {
  const kind = extname(input).toLowerCase();
  const parsedKind = normalizeKind(kind);

  if (options.mock) {
    return {
      text: `[mock:parse] ${kind.slice(1) || 'unknown'} · ${input.slice(-80)}`,
      kind: parsedKind,
      bytes: 0,
      meta: { mock: true },
    };
  }

  const path = safePath(input);
  const { buf, bytes } = assertFile(path, options.maxBytes ?? MAX_BYTES);

  let result: { text: string; meta: Record<string, unknown> };
  try {
    if (kind === '.pdf') result = await parsePdf(buf);
    else if (['.xls', '.xlsx', '.csv'].includes(kind)) result = await parseExcel(buf);
    else if (['.png', '.jpg', '.jpeg', '.webp', '.bmp'].includes(kind)) {
      result = await parseImage(buf, options.ocrLang ?? 'eng');
    } else {
      // 未知扩展名按 UTF-8 纯文本读，仍受大小限制
      result = { text: buf.toString('utf8').slice(0, 100_000), meta: { note: 'unknown-extension-as-text' } };
    }
  } catch (e) {
    const msg = (e as Error).message;
    // 加密 PDF 等场景给出明确错误，不假装成功
    throw new Error(`解析失败 (${kind.slice(1) || 'unknown'}): ${msg.slice(0, 300)}`);
  }

  return {
    text: result.text,
    kind: parsedKind,
    bytes,
    meta: { ...result.meta, path: relative(ROOT, path).replace(/\\/g, '/') },
  };
}
