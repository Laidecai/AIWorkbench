/**
 * 配置校验：只输出「变量名 + 是否已配置」，绝不打印密钥值。
 * 运行：node scripts/check-config.mjs
 */
import Ajv2020 from 'ajv/dist/2020.js';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ajv = new Ajv2020({ allErrors: true, strict: false });
let failed = false;

function validate(jsonRel, schemaRel) {
  try {
    const data = JSON.parse(readFileSync(join(ROOT, jsonRel), 'utf8'));
    const schema = JSON.parse(readFileSync(join(ROOT, schemaRel), 'utf8'));
    const fn = ajv.compile(schema);
    if (!fn(data)) {
      failed = true;
      console.error(`[FAIL] ${jsonRel}: ${ajv.errorsText(fn.errors)}`);
    } else {
      console.log(`[OK] ${jsonRel} 符合 schema`);
    }
    return data;
  } catch (err) {
    failed = true;
    console.error(`[FAIL] ${jsonRel}: ${err.message}`);
    return null;
  }
}

const app = validate('config/app.json', 'config/schemas/app.schema.json');
const providers = validate('config/providers.json', 'config/schemas/providers.schema.json');
validate('config/harnesses.json', 'config/schemas/harnesses.schema.json');
validate('config/pricing.json', 'config/schemas/pricing.schema.json');
validate('config/tools.json', 'config/schemas/tools.schema.json');
validate('config/mcp-servers.json', 'config/schemas/mcp-servers.schema.json');

const envPath = join(ROOT, '.env.local');
const envKeys = new Set();
if (existsSync(envPath)) {
  const text = readFileSync(envPath, 'utf8');
  for (const m of text.matchAll(/^([A-Z][A-Z0-9_]*)\s*=\s*(.+)$/gm)) {
    if (m[2].trim()) envKeys.add(m[1]);
  }
  console.log(`[OK] .env.local 已配置变量: ${[...envKeys].join(', ') || '(无)'}`);
} else {
  console.log('[WARN] .env.local 不存在，复制 .env.example 后填写密钥。');
}

if (providers) {
  const all = [...(providers.presets ?? []), ...(providers.reserved ?? [])];
  const ready = all.filter((p) => p.enabled && envKeys.has(p.envKey)).map((p) => p.id);
  const missing = all.filter((p) => p.enabled && !envKeys.has(p.envKey)).map((p) => p.id);
  console.log(`[INFO] 可调用 provider: ${ready.join(', ') || '(无)'}`);
  if (missing.length) console.log(`[INFO] 待密钥 provider: ${missing.join(', ')}`);
}

if (app) {
  const { host, port } = app.server ?? {};
  console.log(`[INFO] API 将监听 ${host}:${port}，远程访问=${app.security?.allowRemoteAccess}`);
  if (host !== '127.0.0.1' && app.security?.allowRemoteAccess === false) {
    failed = true;
    console.error('[FAIL] host 非本机但 allowRemoteAccess=false，配置冲突。');
  }
}

console.log(failed ? '\n配置校验未通过。' : '\n配置校验通过。');
process.exit(failed ? 1 : 0);
