import { useState } from 'react';
import { Button, Input, Tag } from 'tdesign-react';
import type { DiscoveredHarness, HarnessStatus } from '@ai-workbench/shared';
import { api } from './api';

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
  /** 密钥保存成功后触发父组件刷新 harness 列表（状态应变为就绪）。 */
  onKeySaved?: () => void | Promise<void>;
}

export default function HarnessPanel({ harnesses, selected, onSelect, onKeySaved }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftKey, setDraftKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [hint, setHint] = useState('');

  const openEditor = (id: string) => {
    setEditingId(id);
    setDraftKey('');       // 不保留上一次输入
    setHint('');
  };

  const closeEditor = () => {
    setEditingId(null);
    setDraftKey('');       // 关闭即清空，密钥不留内存
    setHint('');
  };

  const save = async (id: string) => {
    if (!draftKey.trim()) { setHint('请输入密钥'); return; }
    setSaving(true);
    setHint('');
    try {
      // 只发送密钥值，响应不含密钥；前端不持久化
      await api.setProviderKey(id, draftKey.trim());
      setEditingId(null);
      setDraftKey('');
      await onKeySaved?.();
    } catch (e) {
      setHint((e as Error).message.slice(0, 160));
    } finally {
      setSaving(false);
    }
  };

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
          const isApiKey = h.sourceKind === 'api-key';
          const isEditing = editingId === h.id;
          return (
            <div
              key={h.id}
              onClick={() => !isEditing && onSelect(h.id)}
              style={{
                border: `1px solid ${active ? '#2B4C6F' : '#E3ECF4'}`,
                borderLeft: `3px solid ${active ? '#C0714A' : 'transparent'}`,
                padding: '10px 12px',
                marginBottom: 8,
                cursor: isEditing ? 'default' : 'pointer',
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

              {/* API Key 入口：每个 provider 都能添加/更换密钥 */}
              {isApiKey && (
                <div style={{ marginTop: 8 }} onClick={(e) => e.stopPropagation()}>
                  {!isEditing ? (
                    <Button
                      size="small"
                      variant="outline"
                      theme="primary"
                      onClick={() => openEditor(h.id)}
                    >
                      {h.status === 'ready' ? '更换密钥' : '添加密钥'}
                    </Button>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <Input
                        type="password"
                        size="small"
                        autofocus
                        placeholder="粘贴 API Key（仅写入本机 .env.local）"
                        value={draftKey}
                        onChange={setDraftKey}
                        onEnter={() => void save(h.id)}
                      />
                      <div style={{ display: 'flex', gap: 6 }}>
                        <Button size="small" theme="primary" loading={saving} onClick={() => void save(h.id)}>保存</Button>
                        <Button size="small" variant="outline" onClick={closeEditor}>取消</Button>
                      </div>
                      {hint && <div style={{ fontSize: 11, color: '#B4472E', wordBreak: 'break-all' }}>{hint}</div>}
                      <div style={{ fontSize: 10, color: '#7C93A8' }}>
                        密钥只写入本机 .env.local（已 gitignore），不入库、不回显、不写日志。
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
