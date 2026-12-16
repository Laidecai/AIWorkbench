# Changelog

All notable changes to this project are documented here. Format follows Keep a Changelog; versioning follows Semantic Versioning.

## [0.1.0] - 2026-12-15

### Added

- 隔离工作目录 `D:\AIWorkbench`，与 D 盘其他项目完全分离。
- 配置驱动体系：`config/app.json`、`config/providers.json`、对应 JSON Schema、本地覆盖模板。
- 预置 GLM / DeepSeek / 豆包 provider（通用 OpenAI-compatible 协议），本地模型接口预留。
- 安全边界：`.gitignore` 排除密钥/本地配置/运行数据/知识文档，`.env.example` 密钥模板。
- AI 修改契约 `AGENTS.md`，架构/配置/路线图文档。
- 最小服务骨架：Express API + React/Vite/TDesign 前端 + SQLite 事件表结构（待填充）。

## [0.8.3] - 2026-12-16

### Added

- host 驱动真实工作：workbuddy（driver=host）从只读登记改为可通过「宿主信箱桥」派发。任务投递到 `data/host-inbox/<workerId>.json`，worker 保持 starting 等待宿主领取。
- 宿主信箱 API：`GET /api/host-inbox`（列出待处理）、`GET /api/host-inbox/:id`、`POST /api/host-inbox/:id/result`（宿主写回结果 → 完成 worker/task 并把回复写入事件流）、`DELETE /api/host-inbox/:id`。

## [0.8.2] - 2026-12-16

### Fixed

- API 驱动的 worker 此前只登记 `[delegated]` 意图就假完成，从未真正调用 LLM，导致「填了密钥却看不到工作」。现改为真正调用 provider 网关：回复文本、模型、token 用量与费用写入 worker 事件（可回放可审计），调用失败标记 failed 并写脱敏错误，绝不假成功。
- `DiscoveredHarness` 补充 `providerRef` 字段（发现器此前丢弃了该配置），供 api worker 定位 provider。
- 不支持的驱动类型（host/none/unconfirmed）不再假完成，保留 starting 并写不支持事件。

## [0.8.1] - 2026-12-16

### Added

- 前端「添加密钥」入口：在 Agent Harness 列表中为 API Key 类 provider 提供内联密钥输入（密码框），保存后即时刷新状态（待配密钥 → 就绪）。
- 后端 `PUT /api/keys/:id`：密钥写入 `.env.local` 并同步进程环境，响应不含密钥本体；envKey 白名单 + 换行注入防护，空字符串删除。`GET /api/keys/providers` 返回各 provider 配置状态（不含密钥值）。

### Security

- 密钥不入库、不写事件、不回显、不持久化到前端；`.env.local` 保持 gitignore。

## [0.8.0] - 2026-12-16

### Added

- Phase 6 通知告警：告警规则 CRUD（事件类型 + conditions 过滤 + 冷却窗口），评估器按 rule+event 去重、按冷却窗口抑制，触发/抑制/失败全部追加 alert_events。
- 通知渠道：log / 飞书 / 企微 / generic webhook，webhook URL 只存 env 变量名、密钥不入库；mock 模式只记录意图不发请求。
- 运行指标聚合：`/api/metrics/overview`（成功率、失败率、耗时、队列吞吐、token 与费用）与 `/api/metrics/daily`（7 天时序）。
- 前端运维 tab 新增「指标与告警」子页：指标卡片、趋势图、规则管理、告警历史。
- 迁移 005（alert_rules / alert_events）、006（移除外键，保证删除规则后告警历史 append-only 保留）；schemaVersion 4→6。

### Fixed

- 删除有历史的告警规则时外键约束失败：迁移 006 重建 alert_events 去掉外键，规则可删除、历史完整保留。

## [0.7.0] - 2026-12-16

### Added

- Phase 5 文件解析：`file-parse` 工具（PDF via pdf-parse v2 / Excel via xlsx / 图片 OCR via tesseract.js），路径限工作区内、单文件≤20MB、加密 PDF 如实报错、mock 零联网。
- MCP 真实接入：官方 SDK + stdio transport，`config/mcp-servers.json` 配置驱动（env 仅 `${ENV_VAR}` 引用、密钥不入库），工具发现 + 调用 + 事件溯源；本地 echo-server 验证通过。
- RAG 接入文件解析：`knowledge/` 下 PDF/Excel/图片运行时解析后参与 char-bigram 检索（无需落盘）。
- 前端工具面板展示 5 个工具与 3 个 MCP server 状态。
- `pnpm-workspace.yaml` 明确 tesseract.js 构建脚本策略（禁用 postinstall，按需加载语言包）。

## [0.6.0] - 2026-12-16

### Added

- Phase 4 任务队列：`job_queue` 表 + 队列调度器（并发上限 `maxConcurrentRuns`、优先级、状态机 queued/running/completed/failed/retrying、指数退避重试），所有状态变更追加事件。
- 定时任务：5 段 cron 自解析（支持 `*` / `n` / `n,m` / `*/step`）、时区计算（Asia/Shanghai）、分钟级扫描、触发后入队；`scheduled_jobs` 表与管理 API。
- 流程版本回滚：读取历史快照作为新版本写回（不删历史、不复用版本号）；`GET /versions/:n` 与 `POST /:id/rollback`。
- 迁移脚本体系：`001-baseline.sql` 补全基线，`schema_migrations` 记录执行版本，`scripts/init-db.mjs` 改为幂等迁移执行器并校验 schemaVersion。schemaVersion 3→4。
- 前端「运维」tab：队列统计、任务列表、定时任务增删改与 cron 预览、流程版本回滚。

## [0.5.0] - 2026-12-16

### Added

- Phase 3 流程节点引擎：llm / branch / tool / rag / push 五类节点，拓扑执行 + 上下文传递（`{{nodeId}}`）+ 分支跳过 + 追加式事件溯源。
- 分支节点用受限条件解析（禁止 eval）；工具注册表配置化（`config/tools.json`），MCP 接入预留位与调用记录。
- RAG 本地检索：char-bigram TF-IDF 余弦相似度，纯本地零依赖，EmbeddingProvider 接口预留；示例知识库 `knowledge/examples.json`。
- 推送节点渠道配置化，webhook 密钥走 env 不入库；mock 模式只记录意图不发起真实请求。
- 流程定义 JSON schema、CRUD、版本快照、导入导出、执行结果回放；前端新增「流程节点」视图。
- 迁移 003（flow_runs 表），schemaVersion 2→3。

### Fixed

- 流程导出时中文名导致 `ERR_INVALID_CHAR`：改用 ASCII 安全文件名 + RFC 5987 编码原始名。

## [0.4.0] - 2026-12-16

### Added

- Phase 2c 前端可视化：React Flow 编排画布（Run → Task → Worker）、harness 发现清单、追加式事件流实时面板、创建/派发操作栏、启动恢复最近 Run。深海蓝配色规范。
- 安装 Kimi Code CLI（`kimi-code@2.9.0`，兼容 Node 22）到全局 npm 目录（已在用户 PATH，未改 PATH）；本机 `~/.kimi-code` 登录态被识别为 ready。
- 编排路由 `GET /api/orchestration/runs`（最近 Run 列表）。

### Fixed

- harness 状态文案按来源区分（API key 显示「待配密钥」而非「待装 CLI」）。

## [0.3.1] - 2026-12-16

### Fixed

- 修正错误认知：国内 AI 同样有官方 CLI + OAuth 登录态（Qwen Code `qwen`、Kimi Code `kimi`、Ark CLI `arkcli`、doubao-tui `doubao`），可直接驱动，无需 API key。
- harness 新增 `executable` / `cliPromptArg` 配置字段；驱动层改为读配置，不再硬编码厂商命令。
- 状态语义修正：CLI 必须可执行入口就绪才 `ready`，仅有登录态目录为 `discovered`。
- 本机 `~/.kimi-code` 登录态已存在，Kimi 装 CLI 后即 ready。

## [0.3.0] - 2026-12-16

### Added

- Harness 发现层（`config/harnesses.json` + schema）：只读探测本机 agent 登录态，脱敏输出 capabilities，schema 层面禁止读取凭据内容。
- 双驱动来源：CLI 订阅态（claude-code / codex，spawn 官方 CLI 复用登录态）与 API key 态（走 Phase 1 provider 网关）；WorkBuddy 宿主登记、豆包/千问桌面端仅发现。
- 并行编排 Run/Task/Worker 模型，每个 worker 独立 git worktree，追加式事件回放（迁移 002，schemaVersion 2）。
- mock 模式无密钥验证全链路。

### Changed

- 架构文档补充「国内生态 vs 国外三巨头」差异与两种驱动来源的设计决策。

## [0.2.0] - 2026-12-15

### Added

- Provider 网关：统一 OpenAI-compatible chat 接口，mock 模式（`AIWB_MOCK=1`）支持无密钥验证。
- 追加式事件日志与会话历史投影；失败轮次不进入对话历史但完整保留事件供审计。
- 用量/费用统计，`config/pricing.json` 配置化价格表，未确认价格标记 unknown 而非 0 费。
- `scripts/check-providers.mjs` 连通性校验（静态 + `--live` 探活）。
- GitHub 远程推送通道打通（仓库级 URL 覆盖失效的全局代理重写）。

### Changed

- 无（初始版本）。

### Fixed

- 无（初始版本）。
