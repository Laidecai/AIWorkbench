/**
 * Provider seam：统一 chat 实现。
 * - 真实模式：OpenAI-compatible /chat/completions
 * - mock 模式：AIWB_MOCK=1，返回可预测的假响应，便于无密钥验证全链路
 * 密钥从 process.env[envKey] 读取，仅在此处使用，绝不写入日志或响应。
 */
import type { ChatMessage, ChatRequest, ChatUsage, ChatResponse } from '@ai-workbench/shared';
import type { ProviderInfo } from '@ai-workbench/shared';
import { ROOT } from '../config.js';
import { calculateCost } from '../pricing.js';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config({ path: `${ROOT}/.env.local`, override: false });

export function isMockMode(): boolean {
  return process.env.AIWB_MOCK === '1';
}

function assertProviderReady(provider: ProviderInfo, model: string): void {
  if (!provider.enabled) throw new Error(`provider ${provider.id} 未启用`);
  if (model && !provider.models.includes(model)) {
    throw new Error(`模型 ${model} 不在 provider ${provider.id} 的允许列表中`);
  }
}

/** 简单字符估算：仅 mock 模式使用，真实模式用 API 返回的 usage。 */
function estimateTokens(messages: ChatMessage[]): number {
  const chars = messages.reduce((n, m) => n + m.content.length, 0);
  return Math.max(1, Math.ceil(chars / 2));
}

function mockCompletion(request: ChatRequest, provider: ProviderInfo, model: string): ChatResponse {
  const lastUser = [...request.messages].reverse().find((m) => m.role === 'user');
  const text = `[mock:${provider.id}/${model}] 已收到：${lastUser?.content ?? '(空)'}`;
  const usage: ChatUsage = {
    promptTokens: estimateTokens(request.messages),
    completionTokens: estimateTokens([{ role: 'assistant', content: text }]),
    totalTokens: 0,
  };
  usage.totalTokens = usage.promptTokens + usage.completionTokens;
  return {
    runId: randomUUID(),
    sessionId: request.sessionId,
    providerId: provider.id,
    model,
    text,
    usage,
    cost: calculateCost(provider.id, model, usage),
    mock: true,
    createdAt: new Date().toISOString(),
  };
}

/** 统一错误脱敏：去掉任何可能包含 key 的原始响应体。 */
function sanitizeError(status: number, providerId: string): Error {
  return new Error(`provider ${providerId} 调用失败 (HTTP ${status})，请检查密钥/端点/配额`);
}

export async function chatOnce(
  provider: ProviderInfo,
  request: ChatRequest,
): Promise<ChatResponse> {
  const model = request.model || provider.defaultModel;
  assertProviderReady(provider, model);

  if (isMockMode()) {
    return mockCompletion(request, provider, model);
  }

  const apiKey = process.env[provider.envKey];
  if (!apiKey) {
    throw new Error(`provider ${provider.id} 缺少密钥（${provider.envKey}）`);
  }

  const url = `${provider.baseUrl.replace(/\/$/, '')}/chat/completions`;
  let response: globalThis.Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: request.messages,
        ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
        ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
        stream: false,
      }),
    });
  } catch {
    throw new Error(`provider ${provider.id} 网络请求失败，请检查端点连通性`);
  }

  if (!response.ok) {
    throw sanitizeError(response.status, provider.id);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = data.choices?.[0]?.message?.content ?? '';
  const usage: ChatUsage = {
    promptTokens: data.usage?.prompt_tokens ?? 0,
    completionTokens: data.usage?.completion_tokens ?? 0,
    totalTokens: (data.usage?.prompt_tokens ?? 0) + (data.usage?.completion_tokens ?? 0),
  };

  return {
    runId: randomUUID(),
    sessionId: request.sessionId,
    providerId: provider.id,
    model,
    text,
    usage,
    cost: calculateCost(provider.id, model, usage),
    mock: false,
    createdAt: new Date().toISOString(),
  };
}
