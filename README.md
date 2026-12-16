# AIWorkbench

本地端口运行的 AI 工作台：接多个国产大模型，用拖拽工作流把它们串起来跑。

## 当前状态

Phase 6（v0.8.0）：provider 网关、会话事件日志、用量统计、Agent harness 发现（含本地登录态）、并行 worker 编排、React Flow 可视化面板、流程节点引擎（LLM / 分支 / 工具 / RAG / 推送）、流程 JSON 双向同步与版本管理、任务队列与并发控制、失败重试、cron 定时任务、流程版本回滚、数据库迁移体系、文件解析（PDF / Excel / 图片 OCR）、MCP server 真实接入、RAG 文件检索；新增告警规则与多渠道通知、运行指标面板。路线图六阶段全部完成。已装 Kimi Code CLI 并识别登录态，Git 走 SSH 443 直连。

## 快速开始

```bash
# 1. 安装依赖
pnpm install

# 2. 配置密钥（复制模板后填写，.env.local 不会入库）
cp .env.example .env.local

# 3. 校验配置
node scripts/check-config.mjs
node scripts/check-providers.mjs

# 4. 启动开发环境（API :3780 / Web :5180）
pnpm dev
```

打开 http://127.0.0.1:5180 。后端健康检查：http://127.0.0.1:3780/api/health 。

无密钥时可用 mock 模式验证全链路：`AIWB_MOCK=1 pnpm dev`，chat 接口会返回假响应，不发起真实 API 调用。

## 已配置的 Provider

| ID | 厂商 | 端点 | 密钥变量 |
|---|---|---|---|
| `glm` | 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` | `GLM_API_KEY` |
| `deepseek` | DeepSeek | `https://api.deepseek.com/v1` | `DEEPSEEK_API_KEY` |
| `doubao` | 豆包（火山方舟） | `https://ark.cn-beijing.volces.com/api/v3` | `DOUBAO_API_KEY` |
| `local` | 本地模型（预留） | `http://127.0.0.1:11434/v1` | — |

新增厂商只需改配置，不需改代码。详见 [docs/configuration.md](docs/configuration.md)。

## 设计参考

- **CC Switch**：预设供应商 + 本地覆盖、配置集中、密钥本地隔离。
- **DeepSeek Harness**：配置即组合、追加式事件日志、seam 化能力、`AGENTS.md` 作为 AI 可读契约、显式 schema 版本。

## 文档

- [AGENTS.md](AGENTS.md) — AI 修改契约（改仓库前必读）
- [docs/architecture.md](docs/architecture.md) — 架构与数据流
- [docs/configuration.md](docs/configuration.md) — 配置说明
- [docs/roadmap.md](docs/roadmap.md) — 分阶段路线图
- [docs/remote-setup.md](docs/remote-setup.md) — GitHub 远程配置说明
- [CHANGELOG.md](CHANGELOG.md) — 版本变更记录

## 安全

仅监听 localhost。密钥在 `.env.local`，被 `.gitignore` 排除；日志中脱敏。不要把密钥提交到 Git 或贴给任何 AI。

## 远程仓库

本地 git 已初始化并首次提交，但 GitHub 远程推送**尚未完成**（建仓权限 + 本机代理重写问题）。
解决步骤见 [docs/remote-setup.md](docs/remote-setup.md)。
