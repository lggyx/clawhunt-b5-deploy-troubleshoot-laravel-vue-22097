# 云岚照片云 · 归档控制台（v1.4.0 旧部署包，未修复）

> **这是带故障的旧部署骨架**： v1.3.9 升级到 v1.4.0 后上线的版本，部署到生产前未做完整回归。所有已知故障点在源码里以 `TODO(22097)` 标注，修复目标见 `../task.md`。

## 目录

- `routes/api.php`、`app/Http/Controllers/`、`app/Services/`、`app/Models/`、`app/Jobs/`：Laravel 11 后端（业务代码已就绪，故障在部署配置面）。
- `config/`：cors.php / queue.php / logging.php / app.php（含故障配置）。
- `bootstrap/app.php`：应用引导（TrustProxies 声明位置）。
- `database/migrations/`、`database/seeders/`、`database/data/demo-data.json`：结构与虚构种子数据。
- `deploy/nginx-site.conf`：nginx 站点配置（SPA + FastCGI）。
- `deploy/supervisor/horizon.conf`：Supervisor 队列 worker 配置。
- `frontend/`：Vue 3 + Vite 前端（src/api/client.js、App.vue、vite.config.js、.env.production）。
- `deploy.sh`：部署脚本；`composer.json`、`.env.example`：后端依赖与环境样例。

## 问题描述（现场现象）

1. 新机器部署后首页直接抛 `No application encryption key has been specified.`，`php artisan config:cache` 也失败。
2. `storage/logs/laravel.log` 写不进去，报权限拒绝；日志目录属主还是 root、权限 755。
3. 归档任务提交后一直停在 `pending`，`archive` 队列积压 42 条——Supervisor 里的 worker 程序名写的是不存在的 `artisan horizon:work`。
4. `.env` 调整后没有重建配置缓存，`php artisan config:cache` 生成的缓存文件还是 12 月 1 日的旧值（缓存文件比 `.env` 旧）。
5. 前端构建产物访问接口时浏览器报 CORS 错误：`config/cors.php` 的 `allowed_origins` 是 `['*']` 拼写遗留 + `supports_credentials=true` 的非法组合，没有列出前端发布来源。
6. 本地开发时前端把 `VITE_API_BASE_URL` 写死成 `http://localhost:8000/api`，生产构建产物在用户浏览器里全部打到了用户自己的 localhost。
7. 用户登录偶发 419「页面已过期」：nginx 没有传递 `X-Forwarded-Proto`（TLS 终止在 nginx），`bootstrap/app.php` 也未启用 TrustProxies。
8. `LOG_LEVEL=debug` 且 `LOG_DAILY_DAYS=3`，生产环境 debug 堆栈刷屏，3 天滚动导致排障取证日志丢失。

## 环境说明

- 本演示包**无需 PHP/Composer 也能完成验收**：仓库根目录 `node verifier/run.mjs` 做离线契约自检（详见 `../task.md`）。
- 若评审环境有 PHP 8.3 + Composer，可按 `.env.example` 配置后 `composer install && php artisan migrate --seed && php artisan serve` 真实运行本后端。
