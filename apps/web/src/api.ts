const API = 'http://127.0.0.1:3780';

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => req<Record<string, unknown>>('/api/health'),
  harness: () => req<{
    total: number; ready: number; drivable: number;
    bySourceKind: Record<string, number>;
    harnesses: import('@ai-workbench/shared').DiscoveredHarness[];
  }>('/api/harness'),
  listRuns: () => req<{
    total: number;
    runs: import('@ai-workbench/shared').OrchestrationRun[];
  }>('/api/orchestration/runs'),
  createRun: (objective: string) =>
    req<import('@ai-workbench/shared').OrchestrationRun>('/api/orchestration/runs', {
      method: 'POST', body: JSON.stringify({ objective }),
    }),
  createTask: (runId: string, title: string, spec: string) =>
    req<import('@ai-workbench/shared').OrchestrationTask>(`/api/orchestration/runs/${runId}/tasks`, {
      method: 'POST', body: JSON.stringify({ title, spec }),
    }),
  startWorker: (runId: string, taskId: string, harnessId: string) =>
    req<import('@ai-workbench/shared').OrchestrationWorker>(
      `/api/orchestration/runs/${runId}/tasks/${taskId}/workers`,
      { method: 'POST', body: JSON.stringify({ harnessId }) },
    ),
  getRun: (runId: string) =>
    req<import('@ai-workbench/shared').OrchestrationState>(`/api/orchestration/runs/${runId}`),
  getEvents: (runId: string) =>
    req<{
      runId: string; count: number;
      events: import('@ai-workbench/shared').StoredRunEvent[];
      workerEvents: import('@ai-workbench/shared').StoredRunEvent[];
    }>(`/api/orchestration/runs/${runId}/events`),

  // Phase 3: 流程定义与节点引擎
  listFlows: () => req<{
    total: number;
    flows: Array<{ id: string; name: string; version: number; updatedAt: string; definition: import('@ai-workbench/shared').FlowDefinition }>;
  }>('/api/flows'),
  saveFlow: (definition: import('@ai-workbench/shared').FlowDefinition) =>
    req<{ id: string; name: string; version: number }>('/api/flows', {
      method: 'POST', body: JSON.stringify(definition),
    }),
  importFlow: (definition: import('@ai-workbench/shared').FlowDefinition) =>
    req<{ id: string; name: string; version: number }>('/api/flows/import', {
      method: 'POST', body: JSON.stringify(definition),
    }),
  runFlow: (definition: import('@ai-workbench/shared').FlowDefinition) =>
    req<import('@ai-workbench/shared').FlowRunState>('/api/flows/run', {
      method: 'POST', body: JSON.stringify(definition),
    }),
  runSavedFlow: (id: string) =>
    req<import('@ai-workbench/shared').FlowRunState>(`/api/flows/${id}/run`, {
      method: 'POST', body: JSON.stringify({}),
    }),
  getFlowRun: (runId: string) =>
    req<import('@ai-workbench/shared').FlowRunState & { events: import('@ai-workbench/shared').StoredRunEvent[] }>(
      `/api/flows/runs/${runId}`,
    ),
  tools: () => req<{ tools: import('@ai-workbench/shared').ToolDescriptor[] }>('/api/flows/meta/tools'),
  ragSearch: (q: string, topK = 3) =>
    req<{ query: string; documents: number; hits: import('@ai-workbench/shared').RAGHit[] }>(
      `/api/flows/meta/rag?q=${encodeURIComponent(q)}&topK=${topK}`,
    ),
  exportUrl: (id: string) => `${API}/api/flows/${id}/export`,
  rollbackFlow: (id: string, version: number) =>
    req<{ id: string; name: string; version: number }>(`/api/flows/${id}/rollback`, {
      method: 'POST', body: JSON.stringify({ version }),
    }),

  // Phase 4: 调度与运维
  listJobs: () => req<{
    jobs: import('@ai-workbench/shared').QueueJob[];
    stats: Record<string, number>;
  }>('/api/jobs'),
  jobStats: () => req<Record<string, number>>('/api/jobs/stats'),
  tickJobs: () => req<{ ok: boolean }>('/api/jobs/tick', { method: 'POST' }),
  listSchedules: () => req<{ jobs: import('@ai-workbench/shared').ScheduledJob[] }>('/api/scheduler'),
  previewCron: (cron: string) => req<{ cron: string; nextRunAt: string }>('/api/scheduler/preview', {
    method: 'POST', body: JSON.stringify({ cron }),
  }),
  createSchedule: (data: { name: string; flowId: string; cron: string }) =>
    req<import('@ai-workbench/shared').ScheduledJob>('/api/scheduler', {
      method: 'POST', body: JSON.stringify(data),
    }),
  toggleSchedule: (id: string, enabled: boolean) =>
    req<import('@ai-workbench/shared').ScheduledJob>(`/api/scheduler/${id}/toggle`, {
      method: 'POST', body: JSON.stringify({ enabled }),
    }),
  deleteSchedule: (id: string) => req<{ deleted: boolean }>(`/api/scheduler/${id}`, { method: 'DELETE' }),
  tickSchedules: () => req<{ fired: number }>('/api/scheduler/tick', { method: 'POST' }),

  // Phase 5: 文件解析与 MCP
  parseFile: (path: string, ocrLang?: string) =>
    req<{ text: string; kind: string; bytes: number; meta: Record<string, unknown> }>('/api/files/parse', {
      method: 'POST', body: JSON.stringify({ path, ocrLang }),
    }),
  mcpServers: () => req<{
    servers: Array<{ id: string; name: string; enabled: boolean; command: string }>;
  }>('/api/mcp/servers'),
  mcpTools: (serverId: string) => req<{
    serverId: string; tools: Array<{ name: string; description?: string }>;
  }>(`/api/mcp/servers/${encodeURIComponent(serverId)}/tools`),
};
