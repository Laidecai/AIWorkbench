# 架构说明

## 分层

```
config/          配置层：所有行为的定义源（provider、端口、调度、schema 版本）
      ↓
apps/server/     服务层：配置加载 → provider 适配 → 运行引擎 → 持久化
      ↓
packages/shared/ 契约层：前后端共享类型与事件协议
      ↓
apps/web/        交互层：拖拽编排、会话、日志、结果导出
```

## Provider Seam（可替换能力）

参考 DeepSeek Harness 的 seam 模式，每个能力由三部分组成：

- **Service Definition**：`packages/shared/src/provider.ts` 定义统一接口（`chat`、`models`、`health`）。
- **Service Provider**：`apps/server/src/providers/` 下实现 OpenAI-compatible 适配器。
- **Consumer**：运行引擎只调用统一接口，不知道具体厂商。

因此新增厂商只加配置；换协议才加 Provider 实现。

## 事件溯源（Append-only Event Log）

`data/workbench.db` 中 `run_events` 表只追加：

```
run_id | seq | event_type | payload_json | created_at
```

事件类型：`run/start`、`node/start`、`llm/request`、`llm/chunk`、`llm/result`、`tool/call`、`tool/result`、`branch/decision`、`run/end`、`run/error`。

会话与运行状态是事件日志的投影（fold），不是独立可变表。重放、审计、断点恢复都从同一份日志派生。崩溃时由 `run/interrupted` 事件闭合尾部。

## 工作流引擎（规划）

节点类型：LLM、条件分支、MCP 工具、文件解析、RAG 检索、HTTP/Webhook 推送、开始/结束。
编排结果存为 `config/flows/*.json`（版本化、可 diff、可由 AI 生成和修改）；UI 拖拽后导出到同一格式。

## Harness 发现与并行编排（Phase 2a/2b）

借鉴 Orca / T3 Code 的架构思想，但适配国内 AI 生态的现实差异。

### 关键认知：国内生态与国外不同

国外三巨头（Claude Code / Codex / Gemini CLI）是「**CLI 订阅登录态可直接驱动**」，故 Orca/T3 Code 直接 spawn 官方 CLI、复用订阅、不自造 agent loop。
国内（千问 / 豆包 / Kimi / WorkBuddy）恰恰相反：**多为桌面客户端 + API key，稳定可驱动的 CLI 少**。因此本项目的 harness 抽象同时支持两种来源：

- `cli-subscription`：本机已登录 CLI（claude-code、codex），spawn 官方 CLI，凭据留在宿主、不读取不转售。
- `api-key`：`.env.local` 中的 OpenAI-compatible key，走 Phase 1 provider 网关（glm / deepseek / doubao）。
- `host-agent`：WorkBuddy 宿主，只登记不重复启动。
- `desktop-client`：仅发现、不驱动（千问桌面端）。

### 安全边界（硬性）

- 发现器只做「路径/可执行是否存在」探测，**绝不读取或输出任何凭据内容**。`config/schemas/harnesses.schema.json` 只允许 `executable`/`pathExists` 两种 detect 类型，从 schema 层面禁止 fileRead/envRead。
- 真实 CLI worker 只传 prompt，不传密钥；CLI 自行读取宿主登录态。

### 编排模型（Run / Task / Worker）

- **Run**：一次多智能体任务的持久命名空间（objective + status）。
- **Task**：工作项（spec + depends + status）。
- **Worker**：一次执行尝试，绑定一个 harness + 一个独立 git worktree（branch `worker/<taskId>`），互不污染。
- **事件溯源**：意图写入 `orchestration_*` 表，生命周期追加到 `run_events`（run_id = worker.id），可完整回放。
- **mock 模式**：`AIWB_MOCK=1` 时不启动任何进程，worker 立即产出可预测结果，便于无密钥验证全链路。

## 数据边界

- `data/`：运行数据，不入库，靠迁移脚本管理结构。
- `knowledge/`：RAG 文档，不入库。
- `config/*.local.json` 与 `.env.local`：用户私有配置，不入库。

## 安全

- 默认 `127.0.0.1` 绑定，无鉴权（本机自用）。
- 密钥从 `.env.local` 按 `envKey` 读取，日志脱敏，错误响应不回显 key。
- MCP 工具执行需完整记录调用参数与结果，失败不可静默吞掉。
