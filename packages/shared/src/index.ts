/** 前后端共享契约。修改此文件需同步 docs/architecture.md。 */

export interface ProviderConfig {
  id: string;
  name: string;
  enabled: boolean;
  protocol: 'openai-compatible';
  baseUrl: string;
  envKey: string;
  models: string[];
  defaultModel: string;
  notes?: string;
}

export interface ProviderInfo extends ProviderConfig {
  /** 仅表示 .env.local 中是否有值，不暴露密钥本体 */
  hasKey: boolean;
  isPreset: boolean;
}

export interface AppConfig {
  version: number;
  server: { host: string; port: number; corsOrigins: string[] };
  web: { devPort: number };
  database: { driver: string; path: string; schemaVersion: number };
  scheduler: { enabled: boolean; timezone: string; maxConcurrentRuns: number };
  security: { bindLocalhostOnly: boolean; maskKeysInLogs: boolean; allowRemoteAccess: boolean };
  paths: Record<string, string>;
  logging: { level: string; appendOnlyEventLog: boolean };
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  sessionId: string;
  providerId: string;
  model?: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
}

export interface ChatUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ChatResponse {
  runId: string;
  sessionId: string;
  providerId: string;
  model: string;
  text: string;
  usage: ChatUsage;
  cost: { amount: number; currency: string; known: boolean };
  mock: boolean;
  createdAt: string;
}

export type RunEventType =
  | 'run/start'
  | 'node/start'
  | 'llm/request'
  | 'llm/chunk'
  | 'llm/result'
  | 'tool/call'
  | 'tool/result'
  | 'branch/decision'
  | 'run/end'
  | 'run/error'
  | 'run/interrupted';

export interface StoredRunEvent {
  runId: string;
  seq: number;
  type: RunEventType;
  payloadJson: string;
  createdAt: string;
}

export interface SessionInfo {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
}

export interface UsageSummaryRow {
  providerId: string;
  model: string;
  runs: number;
  promptTokens: number;
  completionTokens: number;
  costEstimate: number;
  known: boolean;
}

/** Phase 2: Harness 发现与并行编排 */
export type HarnessSourceKind = 'cli-subscription' | 'api-key' | 'desktop-client' | 'host-agent';
export type HarnessDriver = 'cli' | 'api' | 'host' | 'none' | 'unconfirmed';
export type HarnessStatus = 'ready' | 'discovered' | 'unavailable';

export interface DiscoveredHarness {
  id: string;
  name: string;
  sourceKind: HarnessSourceKind;
  driver: HarnessDriver;
  capabilities: string[];
  status: HarnessStatus;
  detected: Record<string, boolean>;
  executable?: string;
  cliPromptArg?: string;
  loginHint?: string;
  notes?: string;
}

export interface DiscoverySummary {
  total: number;
  ready: number;
  drivable: number;
  bySourceKind: Record<string, number>;
}

export interface OrchestrationTask {
  id: string;
  runId: string;
  title: string;
  spec: string;
  status: string;
  depends: string[];
}

export interface OrchestrationWorker {
  id: string;
  runId: string;
  taskId: string;
  harnessId: string;
  worktreePath: string | null;
  branch: string | null;
  status: string;
  mock: boolean;
}

export interface OrchestrationRun {
  id: string;
  objective: string;
  status: string;
  createdAt: string;
}

export interface OrchestrationState {
  run: OrchestrationRun;
  tasks: OrchestrationTask[];
  workers: OrchestrationWorker[];
}
