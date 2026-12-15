# GitHub 远程配置（已完成）

## 当前状态

- 仓库：https://github.com/Laidecai/AIWorkbench （Private）
- 本地 `origin`：`https://github.com:443/Laidecai/AIWorkbench.git`
- 推送已打通，本地与远程 HEAD 一致。

## 为什么 origin 带 `:443`

本机全局 git 配置有一条失效的 URL 重写：

```
url.https://ghfast.top/https://github.com/.insteadof = https://github.com/
```

它把所有 `https://github.com/...` 流量导向已失效的加速域名 `ghfast.top`，导致推送超时。使用 `https://github.com:443/...` 写法不匹配该重写前缀，从而绕过它。这是**仓库级**配置，不影响全局和其他项目。

环境代理（环境变量 `https_proxy`，当前随会话变化）可正常访问 GitHub，因此推送时**不要**用 `-c http.proxy=` 覆盖它。

## 日常推送

```bash
cd /d/AIWorkbench
git push origin main
```

若某次推送超时，确认环境代理可用后重试即可。

## 遇到 add/add 冲突时

建仓时的初始化 README 与本地 README 冲突属正常。解决：

```bash
git fetch origin main
git rebase origin/main
# 解决冲突后
GIT_EDITOR=true git rebase --continue
git push origin main
```

## 安全提醒

推送前跑一次 `node scripts/check-config.mjs` 与 `git status`，确认无密钥、无 `.env.local`、无 `data/` 文件被纳入提交。
