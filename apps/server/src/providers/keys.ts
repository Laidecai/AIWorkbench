/**
 * Provider 密钥管理：把 key 写入 .env.local（gitignore 排除，绝不入库）。
 * 安全边界（硬性）：
 * - envKey 必须在 providers.json / providers.local.json 声明过的白名单内，禁止写任意环境变量
 * - 密钥值不写事件、不写日志、不回显；API 响应只含 envKey 名与布尔状态
 * - 只改动目标 envKey 行，保留文件其余内容与注释
 * - 写入后立即同步 process.env，使 hasKey / harness 状态即时生效
 */
import { existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, loadProviders } from '../config.js';

const ENV_PATH = join(ROOT, '.env.local');

/** 允许的 envKey 白名单：来自配置中所有 provider（预设 + 本地新增）。 */
function allowedEnvKeys(): Map<string, { providerId: string; envKey: string }> {
  const map = new Map<string, { providerId: string; envKey: string }>();
  for (const p of loadProviders()) {
    if (p.envKey && /^[A-Z][A-Z0-9_]*$/.test(p.envKey)) {
      map.set(p.envKey, { providerId: p.id, envKey: p.envKey });
    }
  }
  return map;
}

/** 由 provider id 找到其 envKey（仅配置中声明过的）。 */
export function envKeyForProvider(providerId: string): string | null {
  const provider = loadProviders().find((p) => p.id === providerId);
  return provider && /^[A-Z][A-Z0-9_]*$/.test(provider.envKey ?? '') ? provider.envKey : null;
}

function readEnvLines(): string[] {
  if (!existsSync(ENV_PATH)) return [];
  return readFileSync(ENV_PATH, 'utf8').split(/\r?\n/);
}

function writeEnvLines(lines: string[]): void {
  writeFileSync(ENV_PATH, lines.join('\n').replace(/\n+$/, '') + '\n', { encoding: 'utf8', mode: 0o600 });
  try { chmodSync(ENV_PATH, 0o600); } catch { /* Windows 上尽力而为 */ }
}

/**
 * 设置密钥。key 为空表示删除该 envKey。
 * 返回不含密钥值的状态。
 */
export function setProviderKey(providerId: string, value: string): {
  providerId: string; envKey: string; configured: boolean;
} {
  const envKey = envKeyForProvider(providerId);
  if (!envKey) throw new Error(`未知 provider 或未声明 envKey: ${providerId}`);
  if (!allowedEnvKeys().has(envKey)) throw new Error(`envKey 不在白名单: ${envKey}`);

  const trimmed = value.trim();
  const lines = readEnvLines();
  const prefix = `${envKey}=`;
  const idx = lines.findIndex((l) => l.trimStart().startsWith(prefix));

  if (!trimmed) {
    // 删除：移除该行
    if (idx >= 0) lines.splice(idx, 1);
    // 去掉删除后残留的连续空行；保留注释与其他配置行
    const cleaned = lines.filter((l, i) => l.trim() !== '' || (i > 0 && lines[i - 1].trim() !== ''));
    lines.length = 0;
    lines.push(...cleaned);
    delete process.env[envKey];
  } else {
    // 密钥值做基本净化：禁止换行（防止注入额外环境变量）
    if (/[\r\n]/.test(trimmed)) throw new Error('密钥值不能包含换行');
    const line = `${envKey}=${trimmed}`;
    if (idx >= 0) lines[idx] = line;
    else lines.push(line);
    process.env[envKey] = trimmed;
  }
  writeEnvLines(lines);
  return { providerId, envKey, configured: Boolean(trimmed) };
}
