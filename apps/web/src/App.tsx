import { useEffect, useState } from 'react';
import { Button, Card, Layout, Tag } from 'tdesign-react';
import type { ProviderInfo } from '@ai-workbench/shared';

const { Header, Content } = Layout;
const API = 'http://127.0.0.1:3780';

export default function App() {
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [error, setError] = useState('');

  const refresh = async () => {
    try {
      const [h, p] = await Promise.all([
        fetch(`${API}/api/health`).then((r) => r.json()),
        fetch(`${API}/api/providers`).then((r) => r.json()),
      ]);
      setHealth(h as Record<string, unknown>);
      setProviders((p.providers as ProviderInfo[]) ?? []);
      setError('');
    } catch (e) {
      setError(String(e));
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Header style={{ background: '#2B4C6F', color: '#FBF9F6', padding: '0 24px' }}>
        <h2 style={{ margin: 0, lineHeight: '64px' }}>AI Workbench</h2>
      </Header>
      <Content style={{ padding: 24 }}>
        <Card title="服务状态" style={{ marginBottom: 16 }}>
          {error ? (
            <p style={{ color: '#C0714A' }}>后端未连接：{error}</p>
          ) : (
            <p>API 运行中 · 版本 {String(health?.version ?? '-')} · 已存事件 {String(health?.storedEvents ?? '-')}</p>
          )}
          <Button theme="primary" onClick={() => void refresh()}>
            刷新
          </Button>
        </Card>

        <Card title="Provider 接口">
          <p style={{ color: '#666' }}>密钥仅显示「已配置 / 未配置」，不显示值。</p>
          <ul style={{ listStyle: 'none', padding: 0 }}>
            {providers.map((p) => (
              <li
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '10px 0',
                  borderBottom: '1px solid #E3ECF4',
                }}
              >
                <strong>{p.name}</strong>
                <code>{p.id}</code>
                <Tag theme={p.hasKey ? 'success' : 'warning'}>
                  {p.hasKey ? '密钥已配置' : '待配置密钥'}
                </Tag>
                <Tag theme={p.enabled ? 'primary' : 'default'}>
                  {p.enabled ? '启用' : '预留'}
                </Tag>
                <span style={{ color: '#666', fontSize: 12 }}>{p.defaultModel}</span>
              </li>
            ))}
          </ul>
        </Card>
      </Content>
    </Layout>
  );
}
