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

## pricing.json

费用统计的价格表，`unit` 固定为每百万 token。每条模型价格含 `input`、`output`、`known`：

- `known: false` 表示该价格未确认，费用记为 0 并在统计中标记 unknown，**不会**被误当成免费。
- 价格全部留空（0 / false）等用户按官方最新价填写，填后置 `known: true`。
- 未列出的模型回退到 `defaults`。

## Mock 模式

环境变量 `AIWB_MOCK=1` 启动后端时，chat 接口返回可预测的假响应（`[mock:provider/model] ...`），不发起真实 API 调用、`usage` 为字符估算值。用于无密钥验证全链路。真实模式需 `.env.local` 填对应密钥。

## harnesses.json（Agent 登录态发现）

每条 harness 声明来源类型、探测规则与驱动方式：

| 字段 | 含义 |
|---|---|
| `sourceKind` | `cli-subscription`（CLI 登录态）/ `api-key` / `host-agent` / `desktop-client` |
| `driver` | `cli` / `api` / `host` / `none`；`cli` 需 `executable` |
| `executable` | CLI 命令名，如 `claude` / `kimi` / `qwen` / `arkcli` / `doubao` |
| `cliPromptArg` | 传 prompt 的参数，如 `-p` / `exec`；默认 `-p` |
| `detect` | 只读探测规则，仅 `executable` / `pathExists`，禁止读凭据 |
| `providerRef` | `sourceKind=api-key` 时指向 `providers.json` 的 provider id |

状态语义：`ready`（可驱动）/ `discovered`（有登录态但 CLI 未装，装后可用）/ `unavailable`（无登录态无 CLI）。

国内 CLI 登录方式：
- **Qwen Code**：`/auth` → Qwen Account with Subscription（浏览器 OAuth）；或 API key / Coding Plan。
- **Kimi Code**：`/login` → OAuth 设备码；凭据在 `~/.kimi-code`。
- **Ark CLI**：`arkcli auth login` 火山 SSO；`arkcli helper` 一键配置到 Claude/Codex。
- **doubao-tui**：`doubao login --api-key` 或 `ARK_API_KEY` 环境变量；配置在 `~/.doubao/config.toml`。

### 本机已装 CLI 的维护信息

| CLI | 版本 | 安装方式 | 位置 | 备注 |
|---|---|---|---|---|
| Kimi Code | 2.9.0 | `npm i -g @moonshot-ai/kimi-code@2.9.0` | `D:\Develop\nodejs\node_global`（已在用户 PATH） | 锁 2.9.0 因最新 2.10.1 需 Node>=24.15，本机 Node 22.23.4。升级 Node 到 24.15+ 后可升 kimi-code。 |
| Claude Code | 2.1.202 | 全局 npm | 同上 | — |

安装注意：本机 npm 静态 `proxy`/`https-proxy` 指向失效端口，安装时用命令级覆盖 `npm_config_proxy=npm_config_https_proxy=$https_proxy`（环境变量端口动态），不写死 npm 配置。PATH 无需改动 —— npm 全局目录已在用户 PATH。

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
