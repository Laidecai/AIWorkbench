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
};
