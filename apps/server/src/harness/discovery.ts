/**
 * Agent harness 发现器（只读）。
 * 借鉴 T3 Code / Orca：编排层只读 capabilities，不认厂商名；凭据留在宿主环境。
 * 安全边界：只探测路径/可执行是否存在，绝不读取或输出任何凭据内容。
 */
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { ROOT } from '../config.js';
import { loadProviders } from '../config.js';

export type SourceKind = 'cli-subscription' | 'api-key' | 'desktop-client' | 'host-agent';
export type Driver = 'cli' | 'api' | 'host' | 'none' | 'unconfirmed';
export type Capability = 'chat' | 'tools' | 'worktree' | 'streaming';

interface DetectRule {
  type: 'executable' | 'pathExists';
  value: string;
}

interface HarnessConfig {
  id: string;
  name: string;
  sourceKind: SourceKind;
  enabled: boolean;
  executable?: string;
  cliPromptArg?: string;
  providerRef?: string;
  detect?: DetectRule[];
  loginHint?: string;
  capabilities: Capability[];
  driver: Driver;
  notes?: string;
}

interface HarnessFile {
  version: number;
  harnesses: HarnessConfig[];
}

export interface DiscoveredHarness {
  id: string;
  name: string;
  sourceKind: SourceKind;
  driver: Driver;
  capabilities: Capability[];
  status: 'ready' | 'discovered' | 'unavailable';
  detected: Record<string, boolean>;
  providerRef?: string;
  executable?: string;
  cliPromptArg?: string;
  loginHint?: string;
  notes?: string;
}

function expandHome(p: string): string {
  if (p === '~') return homedir();
  if (p.startsWith('~/') || p.startsWith('~\\')) return join(homedir(), p.slice(2));
  return resolve(ROOT, p);
}

function executableExists(name: string): boolean {
  const isWindows = process.platform === 'win32';
  const cmd = isWindows ? 'where' : 'which';
  const r = spawnSync(cmd, [name], { encoding: 'utf8', timeout: 5000, windowsHide: true });
  return r.status === 0 && (r.stdout ?? '').trim().length > 0;
}

function loadHarnessConfig(): HarnessFile {
  const data = JSON.parse(readFileSync(join(ROOT, 'config/harnesses.json'), 'utf8')) as HarnessFile;
  const schema = JSON.parse(readFileSync(join(ROOT, 'config/schemas/harnesses.schema.json'), 'utf8'));
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const validate = ajv.compile(schema);
  if (!validate(data)) throw new Error(`config/harnesses.json 校验失败: ${ajv.errorsText(validate.errors)}`);
  return data;
}

export function discoverHarnesses(): DiscoveredHarness[] {
  const cfg = loadHarnessConfig();
  const providers = loadProviders();
  const out: DiscoveredHarness[] = [];

  for (const h of cfg.harnesses) {
    if (!h.enabled) continue;
    const detected: Record<string, boolean> = {};

    for (const rule of h.detect ?? []) {
      if (rule.type === 'executable') {
        detected[`executable:${rule.value}`] = executableExists(rule.value);
      } else if (rule.type === 'pathExists') {
        detected[`path:${rule.value}`] = existsSync(expandHome(rule.value));
      }
    }

    const executableOk = (h.detect ?? [])
      .filter((r) => r.type === 'executable')
      .some((r) => detected[`executable:${r.value}`]);
    const anyPositive = Object.values(detected).some((v) => v);

    let status: DiscoveredHarness['status'];
    if (h.sourceKind === 'api-key') {
      const provider = providers.find((p) => p.id === h.providerRef);
      status = provider?.hasKey ? 'ready' : 'discovered';
      detected['apiKey:configured'] = Boolean(provider?.hasKey);
    } else if (h.driver === 'cli') {
      // CLI 驱动必须可执行入口就绪才算 ready；只有登录态目录算 discovered（装 CLI 后即可用）。
      status = executableOk ? 'ready' : anyPositive ? 'discovered' : 'unavailable';
    } else if (h.driver === 'host') {
      status = anyPositive ? 'ready' : 'unavailable';
    } else {
      status = anyPositive ? 'discovered' : 'unavailable';
    }

    out.push({
      id: h.id,
      name: h.name,
      sourceKind: h.sourceKind,
      driver: h.driver,
      capabilities: h.capabilities,
      status,
      detected,
      ...(h.providerRef ? { providerRef: h.providerRef } : {}),
      ...(h.executable ? { executable: h.executable } : {}),
      ...(h.cliPromptArg ? { cliPromptArg: h.cliPromptArg } : {}),
      ...(h.loginHint ? { loginHint: h.loginHint } : {}),
      ...(h.notes ? { notes: h.notes } : {}),
    });
  }
  return out;
}

/** 汇总：本机有多少可真正驱动的 agent（cli-subscription 或 api-key 已就绪）。 */
export function discoverySummary() {
  const all = discoverHarnesses();
  return {
    total: all.length,
    ready: all.filter((h) => h.status === 'ready').length,
    drivable: all.filter(
      (h) => h.status === 'ready' && (h.driver === 'cli' || h.driver === 'api' || h.driver === 'host'),
    ).length,
    bySourceKind: all.reduce<Record<string, number>>((acc, h) => {
      acc[h.sourceKind] = (acc[h.sourceKind] ?? 0) + 1;
      return acc;
    }, {}),
  };
}
