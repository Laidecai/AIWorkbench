/** 流程定义校验：用 draft 2020-12 schema，与 AGENTS.md 契约一致。 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { ROOT } from '../config.js';
import type { FlowDefinition } from '@ai-workbench/shared';

let cachedValidate: ReturnType<Ajv2020['compile']> | null = null;

export function validateFlow(data: unknown): { ok: boolean; errors: string } {
  if (!cachedValidate) {
    const schema = JSON.parse(readFileSync(join(ROOT, 'config/schemas/flow.schema.json'), 'utf8'));
    const ajv = new Ajv2020({ allErrors: true, strict: false });
    cachedValidate = ajv.compile(schema);
  }
  const ok = cachedValidate(data) as boolean;
  return {
    ok,
    errors: ok ? '' : (cachedValidate.errors ?? []).map((e) => `${e.instancePath} ${e.message}`).join('; '),
  };
}

export function parseFlowDefinition(json: string): FlowDefinition {
  const data = JSON.parse(json) as unknown;
  const result = validateFlow(data);
  if (!result.ok) throw new Error(`流程定义校验失败: ${result.errors}`);
  return data as FlowDefinition;
}
