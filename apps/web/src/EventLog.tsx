import type { StoredRunEvent } from '@ai-workbench/shared';

const TYPE_COLOR: Record<string, string> = {
  'run/start': '#2B4C6F',
  'node/start': '#5A7186',
  'llm/result': '#C0714A',
  'run/end': '#2B4C6F',
  'run/error': '#B4472E',
  'llm/chunk': '#7C93A8',
};

function payloadSummary(json: string): string {
  try {
    const p = JSON.parse(json) as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof p.kind === 'string') parts.push(p.kind);
    if (typeof p.harnessId === 'string') parts.push(p.harnessId);
    if (typeof p.title === 'string') parts.push(p.title);
    if (typeof p.output === 'string') parts.push(p.output.slice(0, 60));
    if (typeof p.objective === 'string') parts.push(p.objective.slice(0, 60));
    return parts.join(' · ') || json.slice(0, 80);
  } catch {
    return json.slice(0, 80);
  }
}

export default function EventLog({ events }: { events: StoredRunEvent[] }) {
  const sorted = [...events].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid #E3ECF4', fontWeight: 600 }}>
        事件流 <span style={{ color: '#7C93A8', fontWeight: 400, fontSize: 12 }}>{events.length} 条 · 追加式</span>
      </div>
      <div style={{ overflowY: 'auto', flex: 1, padding: 8, fontFamily: 'monospace', fontSize: 11 }}>
        {sorted.length === 0 && <div style={{ color: '#7C93A8', padding: 8 }}>暂无事件</div>}
        {sorted.map((e, i) => (
          <div key={`${e.runId}-${e.seq}-${i}`} style={{ padding: '6px 8px', borderBottom: '1px solid #F0F4F8' }}>
            <span style={{ color: TYPE_COLOR[e.type] ?? '#5A7186', fontWeight: 600 }}>{e.type}</span>
            <span style={{ color: '#7C93A8' }}> #{e.seq}</span>
            <div style={{ color: '#1F3548', marginTop: 2, wordBreak: 'break-all' }}>{payloadSummary(e.payloadJson)}</div>
            <div style={{ color: '#9AB0C2', fontSize: 10 }}>{e.createdAt}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
