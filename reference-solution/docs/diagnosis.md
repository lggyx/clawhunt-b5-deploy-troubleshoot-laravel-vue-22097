# 故障诊断与修复记录 —— 云岚照片云 v1.4.0 部署排障（参考解）

本文件按 task.md 要求的三段式（故障复现 → 修复 → 回归）记录 8 个故障点的处理过程。所有现象均为演示环境复现，时间以演示机时钟为准。

## 第一段：故障复现（2026-12-26 21:30–22:10）

| 诊断项 | 复现命令 / 现场证据 | 现象 |
|---|---|---|
| D1 APP_KEY | `php artisan config:cache` → `No application encryption key has been specified.`；`.env` 中 `APP_KEY=` 为空 | 首页 500，加密会话/队列 payload 无法加密 |
| D2 目录权限 | `ls -ld storage` → `drwxr-xr-x root root`；`tail storage/logs/laravel.log` → `Permission denied` | 日志、编译视图、缓存全部写失败 |
| D3 队列积压 | `supervisorctl status` → `yunlan-horizon FATAL`；`php artisan archive:backlog` → 积压 42；`verifier/fixtures/queue-backlog.json` | supervisor 启动命令 `artisan horizon:work` 是不存在的子命令，worker 起不来，归档任务全部滞留 pending |
| D4 配置缓存过期 | `stat` 对比：`bootstrap/cache/config.php` mtime=12-01 08:00 早于 `.env` mtime=12-26 21:47 | `.env` 的新值（如 CORS/日志）根本没生效，行为与旧配置一致 |
| D5 CORS | `curl -X OPTIONS -H 'Origin: https://photos.yunlan-demo.cn'` → 响应无 `Access-Control-Allow-Origin` | `allowed_origins=['*']` 与 `supports_credentials=true` 是非法组合，浏览器全量拦截 |
| D6a 419 反代 | 抓包：请求经 nginx TLS 终止后 Laravel 看到 `$_SERVER['HTTPS']=''`；登录 POST 后 302 → 419 | secure cookie 协议错配 + TrustProxies 未启用 |
| D6b 日志 | `LOG_LEVEL=debug`、`LOG_DAILY_DAYS=3` | 生产 debug 堆栈刷屏，取证日志 3 天即被滚动删除 |
| F1 前端 baseURL | `frontend/.env.production` → `VITE_API_BASE_URL=http://localhost:8000/api` | 用户浏览器请求打到自己的 localhost，全挂 |

## 第二段：修复动作（deploy.sh 8 阶段）

1. **D1**：`php artisan key:generate --force`（deploy.sh 第 2 阶段含格式校验 `^APP_KEY=base64:.{43}=$`）。
2. **D2**：`chown -R www-data:www-data storage bootstrap/cache && chmod -R 775 storage bootstrap/cache`（第 3 阶段）。
3. **D3**：`deploy/supervisor/horizon.conf` 的 `command` 改回真实命令 `php artisan horizon`；`supervisorctl reread && update && restart yunlan-horizon`（第 7 阶段）；积压 42 条任务由恢复的 worker 消化，`php artisan archive:backlog` 归零。
4. **D4**：`config:clear && route:clear && config:cache && route:cache`（第 6 阶段）；新增 `scripts/check-config-cache.sh` 做 mtime 新鲜度断言，可纳入 crontab 巡检。
5. **D5**：`config/cors.php` 的 `allowed_origins` 改为显式列表 `['https://photos.yunlan-demo.cn', 'http://localhost:5173']`，保留 `supports_credentials=true`（显式来源与凭据可共存）。
6. **D6a**：nginx `location @backend` 增加 `fastcgi_param X-Forwarded-Proto $scheme;`；`bootstrap/app.php` 启用 `$middleware->trustProxies(at: '*')`；`config/app.php` 置 `trusted_proxies_enabled => true`。
7. **D6b**：`.env.example` 与 `config/logging.php` 默认值改为 `LOG_LEVEL=error`、`LOG_DAILY_DAYS=14`。
8. **F1**：`frontend/.env.production` 改为 `VITE_API_BASE_URL=/api`（同源相对路径），`frontend/src/api/client.js` 统一错误体解析（F2），`vite.config.js` 开发代理指向 `http://localhost:8000`（F3）。

## 第三段：回归验证

- 部署脚本末位自动执行 `bash scripts/post-deploy-verify.sh`（5 项：health、diag 六项全 ok、归档任务提交 201、非法 type 422、CORS 预检放行）。
- 离线验收：`node verifier/run.mjs` 对参考解 32/32 PASS（见仓库根 `verifier-output.txt`）。
- 负例对照：workspace 骨架 8/32 失败 24 条；hardcoded 负例仅靠注释敷衍，大量断言失败。两次运行 exit 均为 1，证明 verifier 对「未修复」与「假装修复」都有区分度。
