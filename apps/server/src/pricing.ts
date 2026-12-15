/** 费用计算：价格来自 config/pricing.json，known=false 时不计为 0 费而是标记未知。 */
import { ROOT } from './config.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import type { ChatUsage } from '@ai-workbench/shared';

interface Price {
  input: number;
  output: number;
  known: boolean;
  provider?: string;
}

interface PricingFile {
  version: number;
  currency: string;
  unit: string;
  defaults: Price;
  models: Record<string, Price>;
}

function loadPricing(): PricingFile {
  const data = JSON.parse(readFileSync(join(ROOT, 'config/pricing.json'), 'utf8')) as PricingFile;
  const schema = JSON.parse(
    readFileSync(join(ROOT, 'config/schemas/pricing.schema.json'), 'utf8'),
  );
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const validate = ajv.compile(schema);
  if (!validate(data)) {
    throw new Error(`config/pricing.json 校验失败: ${ajv.errorsText(validate.errors)}`);
  }
  return data;
}

export interface CostResult {
  amount: number;
  currency: string;
  known: boolean;
}

export function calculateCost(providerId: string, model: string, usage: ChatUsage): CostResult {
  const pricing = loadPricing();
  const price = pricing.models[model] ?? pricing.defaults;
  const amount =
    (usage.promptTokens / 1_000_000) * price.input +
    (usage.completionTokens / 1_000_000) * price.output;
  return {
    amount: Math.round(amount * 1_000_000) / 1_000_000,
    currency: pricing.currency,
    known: price.known,
  };
}
