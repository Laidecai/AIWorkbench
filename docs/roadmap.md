# 路线图

按阶段推进，每阶段可独立验收，不一次性铺开。

## Phase 0 — 基础建设（完成 / v0.1.0）

- [x] 隔离目录与配置体系
- [x] JSON Schema 与版本约定
- [x] 安全边界（gitignore / env 隔离）
- [x] AI 修改契约 AGENTS.md
- [x] 最小服务骨架跑通（health + 配置读取 + provider 列表）
- [x] GitHub 私有仓库已创建，远程推送配置中（见 docs/remote-setup.md）

## Phase 1 — Provider 网关与会话

- [ ] provider 连通性校验脚本
- [ ] 统一 chat 接口 + 流式输出
- [ ] token / 费用统计（配置化价格表）
- [ ] 会话历史与事件日志回放

## Phase 2 — 可视化编排

- [ ] React Flow 画布与节点面板
- [ ] LLM / 分支 / 工具 / RAG / 推送节点
- [ ] 流程定义 JSON 双向同步
- [ ] 节点实时日志与结果导出

## Phase 3 — 工具与外部集成

- [ ] MCP server 接入与调用记录
- [ ] 文件解析（PDF / Excel / 图片）
- [ ] RAG 本地检索（char-bigram TF-IDF，预留 embedding）
- [ ] Webhook 推送（飞书 / 企微 / 公众号模板）

## Phase 4 — 调度与运维

- [ ] 定时任务面板与失败重试
- [ ] 并发控制与任务队列
- [ ] 流程版本管理与回滚
- [ ] 配置校验与迁移脚本体系
