# 任务说明：云岚照片云 v1.4.0 生产部署排障（Laravel + Vue · B5 出题单 #13084）

## 背景与目标

「云岚照片云」（虚构演示产品，相册存储 + 离线归档）的后端是 Laravel 11（PHP 8.3）+ Horizon 队列，前端是 Vue 3 + Vite SPA，生产部署为 nginx（TLS 终止）→ php-fpm8.3，worker 由 Supervisor 托管。v1.3.9 升级 v1.4.0 换新机器部署时跳过了标准部署流程，上线后故障集中爆发：首页 500、日志写不进、归档任务全部滞留、前端接口全挂、登录 419。

候选人的任务：按本文件给出的**诊断契约**在初始 workspace（带故障的旧部署骨架，故障点以 `TODO(22097)` 标注）上完成 **故障复现 → 修复 → 回归** 三段排障，交付修复后的配置/代码、诊断步骤文档与部署/回归验证脚本。

## 初始 workspace 内容

- `workspace/`：完整可读的 Laravel + Vue 源码骨架。业务代码（路由、控制器、模型、Job、服务）完好，故障全部在**部署配置面**：
  - `routes/api.php`、`app/Http/Controllers/`（Health/Diag/Task）、`app/Services/DeployDiagnoser.php`、`app/Models/ArchiveTask.php`、`app/Jobs/ArchiveAlbum.php`：业务与自检代码。
  - `config/`（cors/queue/logging/app）、`bootstrap/app.php`：含故障配置。
  - `deploy/nginx-site.conf`、`deploy/supervisor/horizon.conf`：含故障的 nginx 与 Supervisor 配置。
  - `frontend/`（Vue 3 + Vite：`src/api/client.js`、`App.vue`、`vite.config.js`、`.env.production`）：含故障的前端配置。
  - `deploy.sh`：缺 4 个部署阶段的旧脚本；`composer.json`、`.env.example`：依赖与环境样例。
  - `README.md`：现场现象清单（8 个故障点）。
- `verifier/fixtures/`：现场证据（队列积压 42 条的 `queue-backlog.json`、配置缓存过期的 mtime 记录 `config-cache.txt`）。

## 故障现象与诊断契约

所有检查项的机器可读版在 `app/Services/DeployDiagnoser.php`（检查项 id D1–D6），前端契约 id F1–F3：

| id | 检查项 | 故障态（workspace） | 修复后必须满足 |
|---|---|---|---|
| D1 | APP_KEY 应用密钥 | `.env.example` 中 `APP_KEY=` 为空，首页抛 `No application encryption key has been specified.` | `APP_KEY=base64:…`（43 位 base64 + `=`，解码 32 字节）；deploy.sh 有格式校验 + `php artisan key:generate --force` 兜底 |
| D2 | storage 目录权限 | `storage/` 属主 root、权限 755，日志/缓存写失败 | `chown -R www-data:www-data storage bootstrap/cache` + `chmod -R 775 storage bootstrap/cache` |
| D3 | 队列 worker / 积压 | Supervisor `command=… artisan horizon:work`（不存在的子命令）→ FATAL，archive 队列积压 42 条 | worker 命令改回真实存在的 `php artisan horizon`；deploy.sh 含 `supervisorctl reread/update/restart yunlan-horizon` |
| D4 | 配置缓存过期 | deploy.sh 只 clear 不重建；`bootstrap/cache/config.php` mtime 早于 `.env` | 先 `config:clear && route:clear` 再 `config:cache && route:cache`（顺序正确）；提供 mtime 新鲜度自检脚本 `scripts/check-config-cache.sh` |
| D5 | CORS 来源 | `allowed_origins=['*']` 与 `supports_credentials=true` 非法组合 | `allowed_origins` 显式列出 `https://photos.yunlan-demo.cn` 与 `http://localhost:5173` |
| D6 | 419 反代 + 日志 | nginx 不传 `X-Forwarded-Proto`、TrustProxies 未启用 → 419；`LOG_LEVEL=debug`、滚动 3 天 | nginx 加 `fastcgi_param X-Forwarded-Proto $scheme;`（非注释）；`bootstrap/app.php` 启用 `$middleware->trustProxies(at: '*')`；日志基线 `error` + 滚动 14 天（`.env.example` 与 `config/logging.php` 默认值一致） |
| F1 | 前端 baseURL | `.env.production` 写死 `http://localhost:8000/api` | 改为同源 `/api`；`client.js` 从 `import.meta.env.VITE_API_BASE_URL` 读取，代码不硬编码 |
| F2 | 前端错误解析 | — | `client.js` 对非 2xx 统一抛出带 `error.code`/`error.message` 的错误，请求带 `Accept: application/json` |
| F3 | dev 代理 | — | `vite.config.js` 开发模式代理 `/api` → `http://localhost:8000` |

配套 API 契约（业务回归用）：`GET /api/health` 200 `{status:"ok",…}`；`GET /api/diag` 200 `{status:"healthy"|"degraded", checks:[{id,label,ok,detail,hint}×6]}`；`POST /api/tasks` 合法 201 `{item:{status:"pending",…}}`、`type` 非法 422 `VALIDATION_ERROR`；`GET /api/tasks/{id}` 不存在 404 `NOT_FOUND`；`POST /api/tasks/{id}/archive` 仅 done 可重归档，否则 409 `INVALID_TRANSITION`；`GET /api/stats` 返回 `{total, by_status:{pending,done,failed}}`（含 0 值键）。

## 修复要求

1. 只修部署配置面与前端配置，业务代码语义不得破坏（verifier 有回归断言）。
2. 修复必须落到真实配置（改注释/写文档而配置不动视为未修复——verifier 有反规避断言）。
3. deploy.sh 补齐为 8 阶段：依赖安装 → APP_KEY 校验（D1）→ 目录权限（D2）→ 迁移种子 → 前端构建 → 缓存重建（D4）→ supervisor 重启（D3）→ 部署后回归（调 `scripts/post-deploy-verify.sh`）。
4. 交付 `docs/diagnosis.md`：按 故障复现 → 修复 → 回归 三段记录 8 个故障点（命令与现场证据）。

## 验收标准（5 条）

1. **四件套齐全**：任务说明（本文件）、初始 workspace、参考解（`reference-solution/`，含修复对照 README 与三段诊断记录）、verifier（`verifier/run.mjs`）齐全，README 列明每份文件用途。
2. **环境可复现**：离线自检模式——`node verifier/run.mjs` 纯 Node 原生（零 npm 依赖、无 PHP 也可确定性复现）；同时提供完整 Laravel/Vue 源码与部署说明（`composer install && php artisan migrate --seed`），供评审在有 PHP 8.3 + Composer 环境真实运行。
3. **verifier 独立设计、覆盖功能与回归**：30 条断言——工程完整性 6 条、诊断引擎执行 D1–D6/F1–F3 共 9 条、deploy.sh 干跑模拟 5 条、反规避与诊断文档 4 条、业务回归与自检 6 条。
4. **区分度**：对参考解全过（exit 0）；对初始 workspace 大量失败（exit 1）；对「只写文档不改配置」的规避负例（`verifier/negatives/hardcoded/`）与未修复副本（`verifier/negatives/incomplete/`）均大量失败；任何按契约完成的正确修复（无论是否与参考解逐字一致）都可通过——verifier 只断言 task.md 契约。
5. **来源与授权**：全部源码/数据自写，MIT 许可，纯虚构数据，无真实生产数据、有效凭证或隐私。

## 离线自检验收说明

本机评测环境无 PHP/Composer，verifier 采用**离线运行时自检**：`verifier/lib/php-parse.mjs` 纯 Node 解析 PHP 配置（`return [...]` 数组、`env()` 默认值）、`.env`、supervisor ini、nginx 指令与 deploy.sh 命令序列；`verifier/lib/diagnose.mjs` 诊断引擎把解析后的结构化配置按 D1–D6/F1–F3 规则执行（非 grep 字符串），并内置 deploy.sh 干跑模拟器校验 8 阶段顺序。`node verifier/run.mjs` 输出 `=== 结果（label）：N passed, M failed ===`，exit 0/1；`node verifier/run-offline-demo.mjs [target]` 可单独运行诊断引擎与干跑模拟演示。参考解实跑取证见仓库根 `verifier-output.txt`。
