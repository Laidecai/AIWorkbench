# AGENTS.md — AI 修改契约

本项目为本地 AI 工作台（localhost only）。**任何 AI 在修改本仓库前必须先读完本文件。** 本文件是权威约定，与聊天记录不一致时以本文件为准。

## 1. 项目定位

- 单用户、本机运行、不暴露到公网。
- 多 provider LLM 网关（智谱 GLM / DeepSeek / 豆包，通用 OpenAI-compatible 协议）。
- 可视化拖拽工作流编排：串行链、条件分支、工具调用（MCP）、定时批处理。
- 全部能力由**配置文件**驱动，代码只负责解释为配置。新增 provider / 模型 / 流程不应改代码。

## 2. 目录地图

| 路径 | 职责 | 是否入库 |
|---|---|---|
| `config/*.json` | 应用与 provider 配置（含 schema） | 是 |
| `config/*.local.json` | 用户本地覆盖（自定义 provider、端点） | 否 |
| `.env.local` | 所有 API Key | 否 |
| `apps/server/` | Express 后端：配置加载、provider 适配、运行引擎、SQLite | 是 |
| `apps/web/` | React + Vite + TDesign 前端：拖拽编排、会话、日志 | 是 |
| `packages/shared/` | 前后端共享类型与协议 | 是 |
| `data/` | SQLite 数据库、日志、导出物 | 否 |
| `knowledge/` | RAG 本地文档 | 否（README 除外） |
| `docs/` | 架构、配置、路线图 | 是 |
| `scripts/` | 维护与迁移脚本 | 是 |

## 3. 修改约定（硬性）

1. **配置优先**：能通过配置实现的，不改代码。新增供应商改 `config/providers.local.json`；改端口/路径改 `config/app.json`。
2. **schema 先行**：修改 `config/*.json` 的结构前，先改 `config/schemas/*.schema.json`，并递增对应 `version`；改数据库结构必须先写 `scripts/migrations/00N-*.sql`，并递增 `app.json` 的 `database.schemaVersion`。schemaVersion 只增不减，不允许覆盖或删除已发布版本。
3. **不碰密钥**：永远不要把 key 写进任何入库文件、日志、错误消息、测试用例或 commit message。日志中 key 必须脱敏。发现疑似泄露立即告知用户。
4. **事件追加**：运行记录（会话消息、节点输入输出、工具调用）只能 append，不能 UPDATE/DELETE。修正靠追加新事件。回放/审计从事件日志派生。
5. **边界清晰**：provider 适配层只做协议转换；编排引擎只做调度；工具调用只做执行与回传。不要在一个模块里混做两件事。
6. **文档同步**：改了配置字段、API 路由或目录结构，必须同步更新 `docs/configuration.md` / `docs/architecture.md` / 本文件对应条目。
7. **最小改动**：只改与任务直接相关的文件。不要顺手格式化无关代码、不要升级无关依赖、不要重写整个模块。

## 4. 新增一个 Provider 的标准步骤

1. 复制 `.env.example` 中对应行到 `.env.local`，填 key。
2. 若为预设厂商：在 `config/providers.json` 的 `presets` 里确认端点与模型名（不填 key）。
3. 若为自定义厂商：复制 `config/providers.local.example.json` 为 `config/providers.local.json`，在 `additions` 里追加一条。
4. 用 `scripts/check-config.mjs` 校验配置合法性与端点连通性。
5. **不要**为此修改 `apps/server/src/providers/` 下的代码，除非协议本身不是 OpenAI-compatible。

## 5. 提交规范

Conventional Commits：`feat: ...` / `fix: ...` / `docs: ...` / `chore: ...` / `refactor: ...` / `config: ...`。
每个提交只做一件事。提交前跑 `pnpm -r typecheck` 与 `pnpm -r test`（存在时），确保无密钥入库。

## 6. 安全边界

- 后端只监听 `127.0.0.1`，`app.json` 中 `allowRemoteAccess` 默认 false；改为 true 必须有用户明确指令。
- `.gitignore` 已排除 `.env*`、`.local.json`、`data/`、`knowledge/`；新增敏感路径必须同步加入。
- MCP 工具执行需记录完整调用与结果（追加式），失败不隐藏。
- 不向公网发送除 LLM API 调用和显式配置的工具调用之外的任何数据。

## 7. 当前阶段

Phase 2：harness 发现 + 并行编排已实现。功能按 `docs/roadmap.md` 分阶段推进，不要一次性铺开。

## 8. Harness 与编排的额外约定

- 新增 agent harness 改 `config/harnesses.json`，不改发现器代码；detect 只允许 `executable` / `pathExists`，**禁止任何读取凭据内容的规则**（schema 已强制）。
- 发现器输出只含状态与 capabilities，不含密钥；`loginHint` 只能是路径提示。
- 编排遵循「意图先提交、副作用后置」：命令写 `orchestration_*` 表 + 追加 `run_events`，真实 CLI 启动在提交后进行。
- worker 事件以 worker.id 作为事件流 run_id；回放时按 worker 列表逐个取。
- 国内 agent 同样有官方 CLI + OAuth 登录态（qwen / kimi / arkcli / doubao-tui），与国外三巨头一样可直接驱动；驱动命令来自配置 `executable` + `cliPromptArg`，新增不改代码。无自有 CLI 的（智谱/DeepSeek）才走 Phase 1 provider 网关。
- harness 状态语义：CLI 必须可执行入口就绪才 `ready`；仅有登录态目录为 `discovered`（装 CLI 后可用）。

## 9. 流程引擎的额外约定

- 流程定义契约在 `config/schemas/flow.schema.json`，节点类型固定五类（llm / branch / tool / rag / push）；新增节点类型必须同时改 schema、共享类型、引擎与前端画布。
- 分支条件只能用受限比较（== != > < >= <= contains），**禁止 eval 或任意代码执行**。
- 上下文引用统一 `{{nodeId}}`；节点输出存 `ctx[nodeId]`，禁止读写外部状态。
- 知识库放 `knowledge/*.json`（示例入库、用户文档被 gitignore）；RAG 用 char-bigram TF-IDF，embedding 接口预留，替换 scoring 不改调用方。
- 工具注册表 `config/tools.json` 不含密钥；mcp 工具当前只登记调用意图，不发起连接。
- 推送 webhook 从 env 读取（变量名按渠道推导），流程定义只存渠道名；mock 模式绝不发真实网络请求。
- 流程每次保存生成新版本快照（`flow_versions`），执行状态与事件可回放；schema 变更写迁移并递增 `database.schemaVersion`。
- 回滚 = 取历史快照作为**新版本**写回，不删历史不复用版本号；版本链只增不减。

## 10. 调度与运维的额外约定

- 所有执行入口统一走任务队列（`enqueue()`），不直接调用执行器；并发上限读 `app.json` 的 `scheduler.maxConcurrentRuns`。
- 失败重试指数退避（`retry_delay_ms * 2^(attempts-1)`），重试与失败都写事件，不静默吞错；到达 `maxAttempts` 才标 failed。
- cron 为 5 段（min hour dom mon dow），dom 与 dow 同时限定时按 AND 处理；时区用 `scheduler.timezone`，下次执行时间按本地时区分量计算。
- 数据库结构以 `scripts/migrations/*.sql` 为准；`apps/server/src/db.ts` 的 CREATE TABLE 仅为运行时兜底。新增表必须写迁移并 bump schemaVersion，`scripts/init-db.mjs` 幂等执行并记录到 `schema_migrations`。

## 11. 文件解析与 MCP 的额外约定

- 文件路径必须在 ROOT 内（禁止 `../` 越界），单文件≤20MB；mock 模式只返回意图，不读真实文件、不下载 OCR 语言包。
- 加密 PDF 如实报错（空口令可试，AES 打开口令不绕过）；tesseract.js 语言包按需加载，不在安装时预下载。
- MCP server 配置在 `config/mcp-servers.json`；env 值只能是 `${ENV_VAR}` 引用（schema 强制），真实密钥放 `.env.local` 或进程环境，禁止明文入库。
- MCP ref 格式 `serverId::toolName`，工具发现与每次调用都追加事件（含耗时/错误），失败不隐藏；短连接调用后即关闭。
- 工具节点执行统一走 `executeTool()`（async），新增 builtin 工具改 `config/tools.json` + `tools.ts` 的 switch，不改节点引擎。

## 12. 告警与指标的额外约定

- 告警规则只匹配事件流（run_events），conditions 用 `kind` / `errorContains` 过滤；同 (rule, event) 只处理一次，冷却窗口内抑制但记 suppressed 事件。
- 通知渠道 webhook URL 只存 env 变量名（webhook_env），值从进程环境读；mock 模式只记意图不发请求。
- alert_events 是 append-only：不设指向 alert_rules 的外键，规则删除后历史必须完整保留（迁移 006）。
- 指标全部从现有表只读派生（flow_runs / job_queue / usage_records / alert_events），不落额外指标表；按天时序无数据补零。

## 13. Provider 密钥入口的额外约定

- 前端「添加密钥」仅把密钥值发到 `PUT /api/keys/:id`，响应只含 `{providerId, envKey, configured}`，**绝不回显密钥本体**。
- 后端把密钥写入 `.env.local`（已 gitignore），并同步 `process.env[envKey]` 使 harness 状态即时从「待配密钥」变「就绪」。密钥不写数据库、不写事件日志、不写任何响应。
- envKey 必须在配置声明的白名单内（`^[A-Z][A-Z0-9_]*$`），拒绝换行注入与未知 provider；删除用空字符串 key。
- 前端密钥只在密码输入框里短暂存在，提交后立即清空，不持久化到组件 state、不写 localStorage。

## 14. API 驱动 worker 的额外约定

- `driver=api` 的 harness 必须真正调用 provider 网关（`chatOnce`），用 `harness.providerRef` 定位 provider；禁止只登记 `[delegated]` 意图就假完成。
- 回复文本、model、usage、cost 写入 worker 的 `llm/result` 事件（run_id = worker.id）；usage 记入 usage_records。密钥不写事件。
- 调用失败写脱敏错误并标记 worker failed，绝不假成功；不支持的驱动类型保留 starting 并写不支持事件。

## 15. host 驱动与宿主信箱的额外约定

- `driver=host` 的 harness（如 workbuddy）通过宿主信箱桥工作：任务投递到 `data/host-inbox/<workerId>.json`（gitignore），worker 保持 starting 等待宿主领取，不假完成。
- 宿主 agent 通过 `GET /api/host-inbox` 领取、`POST /api/host-inbox/:id/result` 写回；写回后由 `finishWorker` 完成 worker/task 并把回复写入事件流。
- 工作台不假设宿主内部如何执行（seam）；信箱文件是任务真相源之一，处理完成标记 done/failed，不删除历史除非显式清理。
