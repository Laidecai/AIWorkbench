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

### Changed

- 无（初始版本）。

### Fixed

- 无（初始版本）。
