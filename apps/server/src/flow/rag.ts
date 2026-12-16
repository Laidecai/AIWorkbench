/**
 * 本地 RAG 检索：char-bigram TF-IDF（余弦相似度）。
 * 纯本地、零依赖、可离线；embedding 接口预留，将来可替换 score() 实现而不改调用方。
 * 文档来自 knowledge/*.json，只读，不写回。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../config.js';
import type { RAGDocument, RAGHit } from '@ai-workbench/shared';

interface VectorDoc {
  doc: RAGDocument;
  tf: Map<string, number>;
  norm: number;
}

/** char-bigram：中文按相邻两字切分，英文/数字按词保留并补 bigram。 */
export function tokenize(text: string): string[] {
  const normalized = text.toLowerCase().replace(/\s+/g, ' ').trim();
  const out: string[] = [];
  for (const seg of normalized.split(' ')) {
    if (!seg) continue;
    if (/^[\x00-\x7f]+$/.test(seg)) {
      out.push(seg);
      for (let i = 0; i < seg.length - 1; i++) out.push(seg.slice(i, i + 2));
    } else {
      for (let i = 0; i < seg.length - 1; i++) out.push(seg.slice(i, i + 2));
      if (seg.length === 1) out.push(seg);
    }
  }
  return out;
}

function tfVector(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  return tf;
}

function norm(v: Map<string, number>): number {
  let sum = 0;
  for (const n of v.values()) sum += n * n;
  return Math.sqrt(sum) || 1;
}

export function loadDocuments(dir = 'knowledge'): RAGDocument[] {
  const base = join(ROOT, dir);
  const docs: RAGDocument[] = [];
  for (const file of readdirSync(base)) {
    if (!file.endsWith('.json')) continue;
    try {
      const data = JSON.parse(readFileSync(join(base, file), 'utf8')) as unknown;
      if (Array.isArray(data)) {
        for (const d of data) {
          if (d && typeof d.id === 'string' && typeof d.content === 'string') {
            docs.push({ id: d.id, title: String(d.title ?? d.id), content: d.content, tags: d.tags });
          }
        }
      }
    } catch {
      // 单文件解析失败不影响其他文档
    }
  }
  return docs;
}

/** 预留 embedding 接口：将来可实现 EmbeddingProvider 并注入 score。 */
export interface EmbeddingProvider {
  embed(text: string): Promise<number[]>;
}

export function search(
  query: string,
  options: { topK?: number; docs?: RAGDocument[]; embedding?: EmbeddingProvider } = {},
): RAGHit[] {
  const { topK = 3, embedding: _embedding } = options;
  const docs = options.docs ?? loadDocuments();
  // 若注入了 embedding provider，调用方应改用 searchAsync；此处保留同步 TF-IDF 实现。
  const qTf = tfVector(tokenize(query));
  const qNorm = norm(qTf);

  const df = new Map<string, number>();
  for (const doc of docs) {
    const toks = tokenize(`${doc.title} ${doc.content}`);
    for (const t of new Set(toks)) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const N = docs.length || 1;

  const vectors: VectorDoc[] = docs.map((doc) => {
    const tf = tfVector(tokenize(`${doc.title} ${doc.content}`));
    for (const t of tf.keys()) {
      const idf = Math.log((N + 1) / ((df.get(t) ?? 0) + 1)) + 1;
      tf.set(t, (tf.get(t) ?? 0) * idf);
    }
    return { doc, tf, norm: norm(tf) };
  });

  const scored = vectors.map((v) => {
    let dot = 0;
    for (const [t, qw] of qTf) {
      const idf = Math.log((N + 1) / ((df.get(t) ?? 0) + 1)) + 1;
      dot += qw * idf * (v.tf.get(t) ?? 0);
    }
    return { doc: v.doc, score: dot / (qNorm * v.norm) };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map((s) => ({
      docId: s.doc.id,
      title: s.doc.title,
      score: Math.round(s.score * 10000) / 10000,
      excerpt: s.doc.content.slice(0, 160),
    }));
}
