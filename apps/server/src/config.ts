import Ajv2020 from 'ajv/dist/2020.js';
import dotenv from 'dotenv';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AppConfig, ProviderConfig, ProviderInfo } from '@ai-workbench/shared';

/** 项目根目录。可用 AIWB_ROOT 覆盖，便于测试与迁移。 */
export const ROOT = process.env.AIWB_ROOT ?? fileURLToPath(new URL('../../..', import.meta.url));

dotenv.config({ path: join(ROOT, '.env.local'), override: false });

function readJson<T>(relPath: string, schemaPath?: string): T {
  const data = JSON.parse(readFileSync(join(ROOT, relPath), 'utf8')) as T;
  if (schemaPath) {
    const schema = JSON.parse(readFileSync(join(ROOT, schemaPath), 'utf8'));
    // 每次用独立实例，避免模块被多处 import 时重复 compile 同一 $id 报错。
    const ajv = new Ajv2020({ allErrors: true, strict: false });
    const validate = ajv.compile(schema);
    if (!validate(data)) {
      throw new Error(`${relPath} 校验失败: ${ajv.errorsText(validate.errors)}`);
    }
    ajv.removeSchema();
  }
  return data;
}

export function loadAppConfig(): AppConfig {
  return readJson<AppConfig>('config/app.json', 'config/schemas/app.schema.json');
}

interface ProvidersFile {
  presets: ProviderConfig[];
  reserved?: ProviderConfig[];
}

interface LocalProvidersFile {
  overrides?: Partial<ProviderConfig>[];
  additions?: ProviderConfig[];
}

/** 合并预设 + reserved + 本地覆盖/新增。返回的 ProviderInfo 不含密钥本体。 */
export function loadProviders(): ProviderInfo[] {
  const base = readJson<ProvidersFile>(
    'config/providers.json',
    'config/schemas/providers.schema.json',
  );
  const localPath = join(ROOT, 'config/providers.local.json');
  const local: LocalProvidersFile = existsSync(localPath)
    ? (JSON.parse(readFileSync(localPath, 'utf8')) as LocalProvidersFile)
    : {};

  const withKey = (p: ProviderConfig, isPreset: boolean): ProviderInfo => ({
    ...p,
    hasKey: Boolean(process.env[p.envKey]),
    isPreset,
  });

  const merged = [...(base.presets ?? []), ...(base.reserved ?? [])].map((preset) => {
    const override = (local.overrides ?? []).find((o) => o.id === preset.id);
    return withKey({ ...preset, ...override } as ProviderConfig, true);
  });

  for (const addition of local.additions ?? []) {
    merged.push(withKey(addition, false));
  }
  return merged;
}
