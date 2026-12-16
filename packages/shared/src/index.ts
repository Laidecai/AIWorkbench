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
  providerRef?: string;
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

/** Phase 3: 流程定义与节点引擎 */
export type FlowNodeType = 'llm' | 'branch' | 'tool' | 'rag' | 'push';

/** 节点配置：类型不同则字段不同，用联合表达而非 any。 */
export type FlowNodeConfig =
  | { type: 'llm'; prompt: string; harnessId?: string; model?: string }
  | { type: 'branch'; expression: string; trueLabel?: string; falseLabel?: string }
  | { type: 'tool'; toolId: string; input?: string }
  | { type: 'rag'; query: string; topK?: number; collection?: string }
  | { type: 'push'; channel: string; template?: string; message?: string };

export interface FlowNode {
  id: string;
  label: string;
  config: FlowNodeConfig;
  position?: { x: number; y: number };
}

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  /** branch 节点用 sourceHandle 区分 true / false 分支 */
  sourceHandle?: 'true' | 'false';
}

export interface FlowDefinition {
  version: 1;
  id?: string;
  name: string;
  nodes: FlowNode[];
  edges: FlowEdge[];
  createdAt?: string;
}

export interface FlowRunStep {
  nodeId: string;
  nodeType: FlowNodeType;
  status: 'pending' | 'running' | 'completed' | 'skipped' | 'failed';
  output?: string;
  branchTaken?: 'true' | 'false';
  error?: string;
}

export interface FlowRunState {
  runId: string;
  flowId: string;
  status: 'running' | 'completed' | 'failed';
  steps: FlowRunStep[];
  startedAt: string;
  finishedAt?: string;
}

export interface ToolDescriptor {
  id: string;
  name: string;
  description: string;
  driver: 'builtin' | 'mcp';
  /** 内置工具名或 MCP server 名；不含任何密钥 */
  ref: string;
  inputHint?: string;
}

export interface RAGDocument {
  id: string;
  title: string;
  content: string;
  tags?: string[];
}

export interface RAGHit {
  docId: string;
  title: string;
  score: number;
  excerpt: string;
}

/** Phase 4: 调度与运维 */
export interface QueueJob {
  id: string;
  kind: string;
  refId: string;
  payload: Record<string, unknown>;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'retrying';
  priority: number;
  attempts: number;
  maxAttempts: number;
  retryDelayMs: number;
  error: string | null;
  resultRef: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  nextRetryAt: string | null;
}

export interface ScheduledJob {
  id: string;
  name: string;
  flowId: string;
  cron: string;
  enabled: boolean;
  timezone: string;
  lastRunAt: string | null;
  nextRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}
