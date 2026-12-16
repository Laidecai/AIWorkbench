import { Tag } from 'tdesign-react';
import type { DiscoveredHarness, HarnessStatus } from '@ai-workbench/shared';

const STATUS_THEME: Record<HarnessStatus, 'success' | 'warning' | 'default'> = {
  ready: 'success',
  discovered: 'warning',
  unavailable: 'default',
};

/** 状态文案按来源区分：CLI 未装 vs API key 未配，避免都显示"待装 CLI"。 */
function statusText(h: DiscoveredHarness): string {
  if (h.status === 'ready') return '就绪';
  if (h.status === 'unavailable') return '不可用';
  if (h.sourceKind === 'api-key') return '待配密钥';
  if (h.driver === 'cli') return '待装 CLI';
  return '待登录';
}

const SOURCE_LABEL: Record<string, string> = {
  'cli-subscription': 'CLI 登录态',
  'api-key': 'API Key',
  'host-agent': '宿主',
  'desktop-client': '桌面端',
};

interface Props {
  harnesses: DiscoveredHarness[];
  selected: string | null;
  onSelect: (id: string) => void;
}

export default function HarnessPanel({ harnesses, selected, onSelect }: Props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid #E3ECF4', fontWeight: 600 }}>
        Agent Harness <span style={{ color: '#7C93A8', fontWeight: 400, fontSize: 12 }}>
          {harnesses.filter((h) => h.status === 'ready').length}/{harnesses.length} 就绪
        </span>
      </div>
      <div style={{ overflowY: 'auto', flex: 1, padding: 8 }}>
        {harnesses.map((h) => {
          const active = selected === h.id;
          const canDrive = h.status === 'ready' && (h.driver === 'cli' || h.driver === 'api');
          return (
            <div
              key={h.id}
              onClick={() => onSelect(h.id)}
              style={{
                border: `1px solid ${active ? '#2B4C6F' : '#E3ECF4'}`,
                borderLeft: `3px solid ${active ? '#C0714A' : 'transparent'}`,
                padding: '10px 12px',
                marginBottom: 8,
                cursor: 'pointer',
                background: active ? '#FBF9F6' : '#FFFFFF',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>{h.name}</strong>
                <Tag theme={STATUS_THEME[h.status]} size="small">{statusText(h)}</Tag>
              </div>
              <div style={{ fontSize: 12, color: '#5A7186', marginTop: 4 }}>
                {SOURCE_LABEL[h.sourceKind] ?? h.sourceKind} · {h.driver}
                {h.executable ? ` · ${h.executable}` : ''}
              </div>
              <div style={{ fontSize: 11, color: '#7C93A8', marginTop: 4 }}>
                {h.capabilities.join(' / ') || '只读登记'}
                {canDrive ? ' · 可驱动' : ''}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
