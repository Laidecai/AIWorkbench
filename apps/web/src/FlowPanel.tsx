import { useState } from 'react';
import { Button, Input, Select } from 'tdesign-react';
import type { FlowDefinition, FlowNodeType, ToolDescriptor } from '@ai-workbench/shared';

interface FlowSummary {
  id: string; name: string; version: number;
}

interface Props {
  flows: FlowSummary[];
  definition: FlowDefinition | null;
  tools: ToolDescriptor[];
  mcpServers: Array<{ id: string; name: string; enabled: boolean }>;
  notice: string;
  onLoad: (id: string) => void;
  onNew: () => void;
  onRename: (name: string) => void;
  onAddNode: (type: FlowNodeType) => void;
  onSave: () => void;
  onRun: () => void;
  onExport: () => void;
  onImport: (text: string) => void;
}

const TYPES: Array<{ value: FlowNodeType; label: string }> = [
  { value: 'llm', label: 'LLM 节点' },
  { value: 'branch', label: '分支节点' },
  { value: 'tool', label: '工具节点' },
  { value: 'rag', label: 'RAG 节点' },
  { value: 'push', label: '推送节点' },
];

export default function FlowPanel({
  flows, definition, tools, mcpServers, notice, onLoad, onNew, onRename, onAddNode, onSave, onRun, onExport, onImport,
}: Props) {
  const [importText, setImportText] = useState('');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: 12, overflowY: 'auto' }}>
      <div style={{ fontWeight: 600, marginBottom: 8 }}>流程库</div>
      <Button size="small" variant="outline" onClick={onNew} block style={{ marginBottom: 8 }}>新建流程</Button>
      {flows.map((f) => (
        <div
          key={f.id}
          onClick={() => onLoad(f.id)}
          style={{
            padding: '8px 10px', border: '1px solid #E3ECF4', marginBottom: 6, cursor: 'pointer',
            background: definition?.id === f.id ? '#FBF9F6' : '#FFFFFF',
            borderLeft: definition?.id === f.id ? '3px solid #C0714A' : '1px solid #E3ECF4',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 600 }}>{f.name}</div>
          <div style={{ fontSize: 11, color: '#7C93A8' }}>v{f.version} · {f.id.slice(0, 8)}</div>
        </div>
      ))}

      <div style={{ borderTop: '1px solid #E3ECF4', marginTop: 8, paddingTop: 8 }}>
        <div style={{ fontWeight: 600, marginBottom: 8 }}>编辑</div>
        {definition ? (
          <>
            <Input
              value={definition.name}
              onChange={onRename}
              placeholder="流程名称"
              size="small"
              style={{ marginBottom: 8 }}
            />
            <div style={{ fontSize: 11, color: '#5A7186', marginBottom: 4 }}>添加节点</div>
            <Select
              placeholder="选择节点类型"
              options={TYPES}
              onChange={(v) => v && onAddNode(v as FlowNodeType)}
              size="small"
              style={{ width: '100%', marginBottom: 8 }}
            />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <Button size="small" theme="primary" onClick={onSave}>保存</Button>
              <Button size="small" theme="warning" onClick={onRun}>执行</Button>
              <Button size="small" variant="outline" onClick={onExport}>导出</Button>
            </div>
            <div style={{ fontSize: 11, color: '#5A7186', marginTop: 10 }}>导入 JSON</div>
            <textarea
              aria-label="导入流程 JSON"
              placeholder="粘贴流程定义 JSON..."
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={3}
              style={{
                width: '100%', fontSize: 11, border: '1px solid #E3ECF4', padding: 6,
                fontFamily: 'monospace', boxSizing: 'border-box',
              }}
            />
            <Button
              size="small" variant="outline" style={{ marginTop: 6 }}
              disabled={!importText.trim()}
              onClick={() => { onImport(importText); setImportText(''); }}
            >导入</Button>
          </>
        ) : (
          <div style={{ fontSize: 12, color: '#7C93A8' }}>新建或选择流程后编辑</div>
        )}
        {notice && <div style={{ fontSize: 11, color: '#C0714A', marginTop: 8, wordBreak: 'break-all' }}>{notice}</div>}
      </div>

      <div style={{ borderTop: '1px solid #E3ECF4', marginTop: 12, paddingTop: 8 }}>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>可用工具（{tools.length}）</div>
        {tools.map((t) => (
          <div key={t.id} style={{ fontSize: 11, padding: '4px 0', borderBottom: '1px solid #F0F4F8' }}>
            <code style={{ color: '#2B4C6F' }}>{t.id}</code>
            <span style={{ color: '#5A7186', marginLeft: 6 }}>{t.driver}</span>
          </div>
        ))}
        <div style={{ fontWeight: 600, margin: '10px 0 6px' }}>MCP Server（{mcpServers.length}）</div>
        {mcpServers.length === 0 && <div style={{ fontSize: 11, color: '#7C93A8' }}>未配置</div>}
        {mcpServers.map((s) => (
          <div key={s.id} style={{ fontSize: 11, padding: '4px 0' }}>
            <code style={{ color: '#2B4C6F' }}>{s.id}</code>
            <span style={{ marginLeft: 6, color: s.enabled ? '#3F7D6E' : '#7C93A8' }}>
              {s.enabled ? '已启用' : '未启用'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
