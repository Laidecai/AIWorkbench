# GitHub 远程配置（待完成）

## 当前状态

本地仓库已初始化并完成首次提交（`152dbde`），`origin` 已设为 `https://github.com/Laidecai/ai-workbench.git`。但**远程仓库尚未创建，推送未执行**，原因有两项：

1. 当前 GitHub 连接方式返回 `403 Resource not accessible by integration`，无创建仓库权限。
2. 本机 git 全局配置了失效的 URL 重写：`url.https://ghfast.top/https://github.com/.insteadof = https://github.com/`，所有 GitHub HTTPS 流量被导向已失效的加速域名。

两项都是全局环境问题，未在本项目中擅自修改。

## 完成步骤（需用户执行）

### 1. 创建私有仓库

在 https://github.com/new 创建名为 `ai-workbench` 的 **Private** 仓库（不要初始化 README，否则需先 pull）。

或给当前 GitHub 连接方式授予仓库创建权限后，由 AI 重新执行建仓。

### 2. 修复 git 代理重写

在终端执行（影响全局，请确认其他项目不受影响后执行）：

```bash
git config --global --unset url."https://ghfast.top/https://github.com/".insteadOf
git config --global --unset http.proxy
```

若仍需代理访问 GitHub，改用当前可用的代理地址：

```bash
git config --global http.proxy http://127.0.0.1:18422
```

### 3. 推送

```bash
cd /d/AIWorkbench
git remote set-url origin https://github.com/Laidecai/ai-workbench.git
git push -u origin main
```

推送前建议再跑一次 `node scripts/check-config.mjs` 确认无密钥入库。
