# GitHub 远程配置（已完成）

## 当前状态（2026-12-16 更新：SSH 为主通道）

- 仓库：https://github.com/Laidecai/AIWorkbench （Private）
- 本地 `origin`：`git@github.com:Laidecai/AIWorkbench.git`（SSH，走 `ssh.github.com:443`）
- 端口 22 在本机会波动超时；SSH config 已切到 GitHub 官方的 443 备用通道（更稳定，能穿过多数防火墙/代理）：
  ```
  Host github.com
    HostName ssh.github.com
    Port 443
    User git
    IdentityFile ~/.ssh/id_ed25519_aiworkbench
    IdentitiesOnly yes
  ```
  首次切换需 `ssh-keyscan -p 443 ssh.github.com >> ~/.ssh/known_hosts`。
- SSH 密钥：`~/.ssh/id_ed25519_aiworkbench`（ed25519，注释 `aiworkbench@laidecai-github`），公钥已登记到 GitHub 账户。
- 本地与远程 HEAD 一致（`d10c01c`）。

## 启动说明

```bash
cd /d/AIWorkbench
pnpm dev        # 一条命令同时起 API(:3780) 与 Web(:5180)
```

**注意**：`apps/server` 的 `dev` 脚本用 `tsx src/index.ts`（非 watch 模式）。原因是本机 pnpm 11 的 `--parallel` 与 `tsx watch` 组合会导致后端进程挂起、不监听端口（前端正常但报「后端未连接 / TypeError: Failed to fetch」）。若需后端热重载，单独在 `apps/server` 目录运行 `pnpm dev:watch`（会占 3780，此时不要同时跑 root 的 `pnpm dev`）。

## 日常推送（SSH，首选）

```bash
cd /d/AIWorkbench
git push origin main
```

SSH 直连不经过 HTTP 代理，稳定；不再需要注入代理端口。验证通道：`ssh -T git@github.com`，应返回 `Hi Laidecai! ... successfully authenticated`。

下方 HTTPS 代理方案与 API 兜底脚本保留作为 SSH 不可用时的备选。

## 为什么 origin 带 `:443`

本机全局 git 配置有一条失效的 URL 重写：

```
url.https://ghfast.top/https://github.com/.insteadof = https://github.com/
```

它把所有 `https://github.com/...` 流量导向已失效的加速域名 `ghfast.top`，导致推送超时。使用 `https://github.com:443/...` 写法不匹配该重写前缀，从而绕过它。这是**仓库级**配置，不影响全局和其他项目。

环境代理（环境变量 `https_proxy`，当前随会话变化）可正常访问 GitHub，因此推送时**不要**用 `-c http.proxy=` 覆盖它。

## 日常推送（重要）

本机全局 `http.proxy` 指向失效端口，`git push` 会优先读它而忽略环境变量；且环境代理端口每次会话都会变。可靠推送方式 —— **显式把当前 `https_proxy` 注入 git**：

```bash
cd /d/AIWorkbench
PROXY=$(env | grep -i '^https_proxy=' | head -1 | cut -d= -f2-)
GIT_TERMINAL_PROMPT=0 git -c http.proxy="$PROXY" push origin main
```

若推送超时，先用 `curl -sS --max-time 10 -o /dev/null -w "%{http_code}" https://github.com/Laidecai/AIWorkbench` 确认通道（必须是 github.com，api.github.com 通不代表 git 协议通），再重试。`origin` 的 `:443` 写法继续保留以绕过失效的 `insteadOf` 重写。

## 兜底：git 协议被代理阻断时

若 `github.com` 的 CONNECT 隧道返回 502 但 `api.github.com` 正常（2026-12-16 出现过），用 REST API 重建 commit 推送：

```bash
node scripts/push-via-api.mjs
```

脚本从 git credential 读 token（不打印），逐 blob 上传 → 建 tree → 建 commit（保留 parent/author/message）→ 更新 ref。内容无损，但 commit SHA 会与本地不同。之后代理恢复时对齐历史：

```bash
PROXY=$(env | grep -i '^https_proxy=' | head -1 | cut -d= -f2-)
git -c http.proxy="$PROXY" fetch origin main
GIT_EDITOR=true git rebase --onto origin/main HEAD~1 HEAD --empty=drop
git branch -f main HEAD && git checkout main
git -c http.proxy="$PROXY" push origin main
```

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
