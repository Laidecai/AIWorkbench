/**
 * Provider 连通性校验。
 * 默认只做静态校验（端点格式 + 密钥是否配置），不联网。
 * 加 --live 时对已配置密钥的 provider 发一个最小 chat 请求做真实探活。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const live = process.argv.includes('--live');

const providersFile = JSON.parse(readFileSync(join(ROOT, 'config/providers.json'), 'utf8'));
const all = [...providersFile.presets, ...(providersFile.reserved ?? [])];

let failed = false;
for (const p of all) {
  const key = process.env[p.envKey];
  if (!p.enabled) {
    console.log(`[SKIP] ${p.id} (${p.name}) 未启用`);
    continue;
  }
  let urlOk = false;
  try {
    const u = new URL(p.baseUrl);
    urlOk = u.protocol === 'https:' || u.hostname === '127.0.0.1';
  } catch {
    urlOk = false;
  }
  if (!urlOk) {
    failed = true;
    console.error(`[FAIL] ${p.id} baseUrl 非法: ${p.baseUrl}`);
    continue;
  }
  if (!key) {
    console.log(`[WARN] ${p.id} 缺少密钥 ${p.envKey}（端点格式正常）`);
    continue;
  }
  console.log(`[OK] ${p.id} 端点合法且密钥已配置`);

  if (live) {
    try {
      const res = await fetch(`${p.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: p.defaultModel, messages: [{ role: 'user', content: 'ping' }], max_tokens: 1 }),
        signal: AbortSignal.timeout(15000),
      });
      console.log(res.ok ? `[OK] ${p.id} 真实探活成功 (HTTP ${res.status})` : `[FAIL] ${p.id} 探活失败 (HTTP ${res.status})`);
      if (!res.ok) failed = true;
    } catch (e) {
      failed = true;
      console.error(`[FAIL] ${p.id} 探活异常: ${e.message}`);
    }
  }
}

console.log(failed ? '\n校验失败。' : '\n静态校验通过。' + (live ? '' : '（加 --live 做真实探活）'));
process.exit(failed ? 1 : 0);
