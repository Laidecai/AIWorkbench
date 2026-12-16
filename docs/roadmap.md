# 路线图

按阶段推进，每阶段可独立验收，不一次性铺开。

## Phase 0 — 基础建设（完成 / v0.1.0）

- [x] 隔离目录与配置体系
- [x] JSON Schema 与版本约定
- [x] 安全边界（gitignore / env 隔离）
- [x] AI 修改契约 AGENTS.md
- [x] 最小服务骨架跑通（health + 配置读取 + provider 列表）
- [x] GitHub 私有仓库已创建，远程推送配置中（见 docs/remote-setup.md）

## Phase 1 — Provider 网关与会话（完成 / v0.1.0）

- [x] provider 连通性校验脚本（静态 + `--live` 探活）
- [x] 统一 chat 接口 + mock 模式（`AIWB_MOCK=1`，无密钥可验证）
- [x] token / 费用统计（配置化价格表 `config/pricing.json`，未确认价格标记 unknown）
- [x] 会话历史投影与追加式事件日志回放
- [ ] 流式 SSE 输出（当前为非流式，留待后续）

## Phase 2 — 可视化编排

### 2a/2b — Harness 发现与并行编排（后端，完成）

- [x] harness 发现层：扫描本机 agent 登录态，只读脱敏，输出 capabilities（`config/harnesses.json`）
- [x] 两种驱动来源：CLI 订阅态（claude/codex）+ API key 态（glm/deepseek/doubao）
- [x] Run/Task/Worker 编排模型 + git worktree 隔离（迁移 002，schemaVersion 2）
- [x] mock 模式并行验证 + 追加式事件回放

### 2c — 前端可视化（完成）

- [x] React Flow 画布：Run → Task → Worker 节点图，深海蓝配色规范
- [x] harness 发现清单与并行 worker 状态面板（按来源区分状态文案）
- [x] 追加式事件流实时轮询展示
- [x] 创建 Run / 添加任务 / 派发 Harness 操作栏，启动自动恢复最近 Run
- [x] LLM / 分支 / 工具 / RAG / 推送节点（Phase 3）
- [x] 流程定义 JSON 双向同步（Phase 3）
- [x] 结果导出（Phase 3）

## Phase 3 — 工具与外部集成（完成 / v0.5.0）

- [x] 流程定义契约（`config/schemas/flow.schema.json`）+ 五类节点执行引擎
- [x] 分支节点：受限条件表达式（== != > < >= <= contains，无 eval），跳过未选中子树
- [x] 工具节点：内置工具（echo / uppercase / json-parse）+ MCP 接入预留位与调用记录
- [x] RAG 本地检索：char-bigram TF-IDF（余弦相似度），embedding 接口预留，知识库 `knowledge/*.json`
- [x] Webhook 推送节点：渠道配置化，密钥走 env，mock 模式只记录意图不发真实请求
- [x] 流程 CRUD / 版本快照 / JSON 导入导出 / 执行结果回放
- [x] 文件解析（PDF / Excel / 图片）（Phase 5 完成）
- [x] 真实 MCP server 连接（Phase 5 完成）

## Phase 4 — 调度与运维（完成 / v0.6.0）

- [x] 定时任务面板与失败重试（cron 5 段解析、时区计算、指数退避重试；面板含定时表单与扫描触发）
- [x] 并发控制与任务队列（job_queue、maxConcurrentRuns、优先级、状态机、事件溯源）
- [x] 流程版本管理与回滚（历史快照作为新版本写回，版本链只增不减）
- [x] 配置校验与迁移脚本体系（001 基线 + 002/003/004，schema_migrations 执行记录，启动幂等）

### 遗留（Phase 6 已完成）

- [x] 通知告警与运行指标面板

## Phase 5 — 文件解析与 MCP（完成 / v0.7.0）

- [x] 文件解析工具：PDF（pdf-parse v2）/ Excel（xlsx）/ 图片 OCR（tesseract.js，按需加载语言包），路径限工作区内、20MB 上限、加密 PDF 如实报错
- [x] MCP server 真实接入：官方 SDK + stdio transport，配置驱动（config/mcp-servers.json），工具发现 + 调用 + 事件溯源，env 只接受 ${ENV_VAR} 引用
- [x] RAG 接入文件解析：knowledge/ 下 PDF/Excel/图片运行时解析后参与 char-bigram 检索
- [x] 前端工具面板展示 builtin/MCP 工具与 server 状态
- [ ] 通知告警与运行指标面板

## Phase 6 — 通知告警与运行指标（完成 / v0.8.0）

- [x] 告警规则 CRUD（匹配事件类型 + conditions.kind/errorContains + 冷却窗口）
- [x] 通知渠道：log / 飞书 / 企微 / generic webhook，密钥只存 env 变量名不入库，mock 只记录意图
- [x] 告警评估器：去重（rule+event）+ 冷却抑制，触发/抑制/失败全写 alert_events
- [x] 运行指标聚合：成功率/失败率/平均耗时、队列吞吐、token 用量与费用、按天时间序列
- [x] 前端「指标与告警」子面板：指标卡片、7 天趋势图、规则管理、告警历史
- [x] 迁移 005（告警表）+ 006（移除外键，保证规则删除后历史保留），schemaVersion 4→6
