# 配置说明

所有配置均为 JSON，带 JSON Schema（`config/schemas/`）。AI 修改配置前先读对应 schema，改完跑 `node scripts/check-config.mjs` 校验。

## app.json

控制端口、数据库、调度、安全边界、路径。关键字段：

| 字段 | 含义 | 默认 |
|---|---|---|
| `server.host` | 绑定地址 | `127.0.0.1` |
| `server.port` | API 端口 | `3780` |
| `web.devPort` | 前端 dev 端口 | `5180` |
| `database.schemaVersion` | 数据库结构版本（只增） | `1` |
| `scheduler.timezone` | 定时调度时区 | `Asia/Shanghai` |
| `security.allowRemoteAccess` | 允许非本机访问 | `false` |

## providers.json

`presets` 是内置厂商，`reserved` 是预留接口（如 `local`）。每条 provider：

```json
{
  "id": "deepseek",
  "name": "DeepSeek",
  "enabled": true,
  "protocol": "openai-compatible",
  "baseUrl": "https://api.deepseek.com/v1",
  "envKey": "DEEPSEEK_API_KEY",
  "models": ["deepseek-chat", "deepseek-reasoner"],
  "defaultModel": "deepseek-chat",
  "notes": "..."
}
```

- `id`：小写连字符，唯一。
- `baseUrl`：OpenAI 兼容根地址，含 `/v1` 或 `/api/paas/v4`。
- `envKey`：从 `.env.local` 读 key 的变量名，**不是 key 本身**。
- `enabled`：false 则界面隐藏、不参与调度。

## providers.local.json（不入库）

复制 `providers.local.example.json` 为 `providers.local.json`：

- `overrides`：按 `id` 覆盖预设字段（如换 baseUrl、改默认模型）。
- `additions`：追加全新 provider。

本地文件优先级高于 `providers.json`。

## 密钥

1. `cp .env.example .env.local`
2. 填 `GLM_API_KEY` / `DEEPSEEK_API_KEY` / `DOUBAO_API_KEY`
3. 新增 provider 时追加 `PROVIDER_<id>_API_KEY=...`，并在配置里用同一个变量名

`.env.local` 被 `.gitignore` 排除。密钥不得出现在任何入库文件、日志或 commit message 中。

## 流程定义（规划）

`config/flows/*.json`，由 UI 拖拽导出，也可由 AI 直接读写。结构：

```json
{
  "version": 1,
  "id": "example-flow",
  "name": "生成 → 审查",
  "nodes": [],
  "edges": [],
  "schedule": null
}
```
