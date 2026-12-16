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

## 工作流引擎（Phase 3 实现）

五类节点：`llm`（提示词 + harness）、`branch`（条件路由）、`tool`（内置 + MCP 预留）、`rag`（本地检索）、`push`（Webhook 渠道）。

- **契约**：`config/schemas/flow.schema.json`，节点/边/位置全部 JSON 化，AI 可直接读写；流程存 `flows` 表并写 `flow_versions` 版本快照，UI 拖拽导出同一格式（双向同步）。
- **执行**：`flow/engine.ts` 拓扑排序 → 逐节点执行 → 输出写入 `ctx[nodeId]`，后续节点用 `{{nodeId}}` 引用。分支节点用受限条件解析（`== != > < >= <= contains`，**禁止 eval**），把未选中 handle 的独占后代标记为 skipped，汇合点不跳过。
- **事件溯源**：每个节点的 start/result/skip/error 追加到 `run_events`（run_id = flowRunId），执行结果存 `flow_runs.steps_json`，可完整回放。
- **RAG**：`knowledge/*.json` 为知识源，char-bigram TF-IDF 余弦相似度，纯本地零依赖；`EmbeddingProvider` 接口预留，将来可替换 scoring 不改调用方。
- **工具**：`config/tools.json` 注册表，builtin 立即执行，mcp 只记录调用意图（Phase 4 接真实 server）；任何配置都不含密钥。
- **推送**：渠道 webhook 从 env 读取，流程定义只存渠道名；mock 模式只记录意图不发真实请求。

## Harness 发现与并行编排（Phase 2a/2b）

借鉴 Orca / T3 Code 的架构思想，但适配国内 AI 生态的现实差异。

### 关键认知：国内 AI 同样支持 CLI 登录态（2026-12-16 修正）

> 早期版本曾断言「国内 AI 没有可驱动的 CLI 登录态」，这是**错误的**，已据实修正。核查结论：国内主流厂商都提供了官方编码 CLI，且支持账号 OAuth / 设备码登录，凭据本地缓存，可像国外三巨头一样直接驱动、无需 API key。

| 厂商 | 官方 CLI | 登录态机制 | 配置目录 |
|---|---|---|---|
| 通义千问 | Qwen Code（`qwen`） | Qwen OAuth 订阅登录 | `~/.qwen` |
| Kimi | Kimi Code（`kimi`，`@moonshot-ai/kimi-code`） | `/login` OAuth 设备码 | `~/.kimi-code`（旧版 Python CLI 用 `~/.kimi`） |
| 豆包/火山 | Ark CLI（`arkcli`）、doubao-tui（`doubao`） | 火山 SSO / `doubao login --api-key` | `~/.doubao/config.toml` |
| 智谱/DeepSeek | 无自有 CLI | Coding Plan 经 Claude/Codex 端点 | — |

因此 Orca / T3 Code 的「spawn 官方 CLI、复用登录态、不自造 agent loop」思想**完全适用于国内**。harness 抽象统一支持：

- `cli-subscription`：本机已登录 CLI（claude-code、codex、kimi、qwen、arkcli、doubao-tui），spawn 官方 CLI，凭据留在宿主、不读取不转售。命令与 prompt 参数来自配置（`executable` / `cliPromptArg`），新增 agent 不改代码。
- `api-key`：`.env.local` 中的 OpenAI-compatible key，走 Phase 1 provider 网关（glm / deepseek / doubao）。
- `host-agent`：WorkBuddy 宿主，只登记不重复启动。

**状态语义**：CLI 驱动必须可执行入口就绪才 `ready`；仅有登录态目录（CLI 未装）为 `discovered` —— 装上 CLI 即可用，这正是本机 Kimi 的现状。

### 安全边界（硬性）

- 发现器只做「路径/可执行是否存在」探测，**绝不读取或输出任何凭据内容**。`config/schemas/harnesses.schema.json` 只允许 `executable`/`pathExists` 两种 detect 类型，从 schema 层面禁止 fileRead/envRead。
- 真实 CLI worker 只传 prompt，不传密钥；CLI 自行读取宿主登录态。

### 编排模型（Run / Task / Worker）

- **Run**：一次多智能体任务的持久命名空间（objective + status）。
- **Task**：工作项（spec + depends + status）。
- **Worker**：一次执行尝试，绑定一个 harness + 一个独立 git worktree（branch `worker/<taskId>`），互不污染。
- **事件溯源**：意图写入 `orchestration_*` 表，生命周期追加到 `run_events`（run_id = worker.id），可完整回放。
- **mock 模式**：`AIWB_MOCK=1` 时不启动任何进程，worker 立即产出可预测结果，便于无密钥验证全链路。

## 调度与运维（Phase 4 实现）

- **任务队列**（`scheduler/queue.ts`）：统一执行入口 `enqueue(kind, refId, payload)`。tick 抢占式领取 queued 任务，受 `maxConcurrentRuns` 限制；执行后写 `result_ref`。失败按指数退避进 retrying，每次状态变更追加事件到 run_events（run_id = job id）。
- **定时任务**（`scheduler/timer.ts`）：5 段 cron 自解析（`*` / `n` / `n,m` / `*/step`），按 `scheduler.timezone` 的本地时间分量计算 next_run_at。到期任务入队并把 next_run_at 推到下一次，触发与错误都写事件。
- **版本回滚**：`flow_versions` 保存每次保存的快照；回滚读取历史快照作为新版本写回（version+1），历史链完整保留。
- **迁移体系**：`scripts/migrations/NNN-*.sql` 为结构权威来源，`schema_migrations` 记录已执行版本，`init-db.mjs` 幂等执行并校验 `app.json` 的 schemaVersion 与实际一致。

## 文件解析与 MCP（Phase 5 实现）

- **文件解析**（`files/parse.ts`）：按扩展名分派到 pdf-parse v2（PDF）、xlsx（Excel，逐 sheet TSV）、tesseract.js（图片 OCR）。沙箱：路径限 ROOT 内、20MB 上限、加密 PDF 如实报错。mock 模式零文件读取、零语言包下载。
- **MCP**（`mcp/client.ts`）：官方 SDK + stdio transport，`config/mcp-servers.json` 配置驱动。env 只允许 `${ENV_VAR}` 引用（schema 强制），密钥留在宿主环境。每次调用新建短连接、超时控制、调用后关闭；工具发现与调用全部追加事件（run_id = `mcp:<server>:<tool>`）。
- **RAG 文件检索**：`loadDocumentsAsync()` 在检索时解析 `knowledge/` 下的 PDF/Excel/图片为文本，与 JSON 文档一起做 char-bigram TF-IDF，结果不落盘。

## 告警与指标（Phase 6 实现）

- **告警**（`alerts/`）：规则存 `alert_rules`（事件类型 + conditions + 渠道 + 冷却窗口）；评估器扫描 run_events，按 (rule_id, source_event_id) 去重、按冷却窗口抑制，结果写入 append-only 的 `alert_events`。通知渠道（log / 飞书 / 企微 / generic）的 webhook URL 只存 env 变量名，密钥不入库。
- **指标**（`metrics/aggregate.ts`）：全部从现有表只读派生——成功率/失败率/平均耗时来自 flow_runs，队列吞吐来自 job_queue，token 与费用来自 usage_records，告警统计来自 alert_events。按天时序用 SQLite 递归 CTE 补零。
- **迁移 006**：移除 alert_events 的 rule_id 外键，使规则删除后告警历史仍保留（append-only 契约优先于引用完整性）。

## 数据边界

- `data/`：运行数据，不入库，靠迁移脚本管理结构。
- `knowledge/`：RAG 文档，不入库。
- `config/*.local.json` 与 `.env.local`：用户私有配置，不入库。

## 安全

- 默认 `127.0.0.1` 绑定，无鉴权（本机自用）。
- 密钥从 `.env.local` 按 `envKey` 读取，日志脱敏，错误响应不回显 key。
- MCP 工具执行需完整记录调用参数与结果，失败不可静默吞掉。
