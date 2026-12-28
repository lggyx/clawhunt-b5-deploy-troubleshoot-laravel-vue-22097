# 云岚照片云 · v1.4.0 生产部署修复包（参考解）

这是 `../workspace/` 旧部署骨架的**修复后版本**：业务代码不变，部署配置面完成 8 项修复（对应诊断契约 D1–D6 与前端契约 F1–F3），并补齐部署脚本、巡检脚本与诊断记录。

## 与 workspace 的差异（故障 → 修复对照）

| # | 诊断项 | workspace（故障态） | reference-solution（修复态） |
|---|---|---|---|
| 1 | D1 APP_KEY | `.env.example` APP_KEY 为空 | APP_KEY 已内置纯演示用密钥（非真实凭证），deploy.sh 增加密钥校验/生成阶段 |
| 2 | D2 目录权限 | `DEMO_STORAGE_WRITABLE=false`、deploy.sh 无权限阶段 | `.env.example` 置 true；deploy.sh 第 3 阶段 `chown www-data` + `chmod 775 storage bootstrap/cache` |
| 3 | D3 队列积压 | supervisor `command=artisan horizon:work`（不存在的子命令），积压 42 条 | `command=php artisan horizon`；deploy.sh 第 6 阶段 `supervisorctl reread/update/restart` |
| 4 | D4 配置缓存过期 | deploy.sh 只 `config:clear` 不重建；无 mtime 自检 | deploy.sh 第 5 阶段 `config:clear && route:clear && config:cache && route:cache`；scripts/check-config-cache.sh 断言缓存 mtime ≥ .env mtime |
| 5 | D5 CORS | `allowed_origins = ['*']` 且 `supports_credentials=true`（非法组合） | 显式列出 `https://photos.yunlan-demo.cn` 与 `http://localhost:5173` |
| 6 | D6 419/反代 | nginx 不传 `X-Forwarded-Proto`；`trustProxies` 未启用；`trusted_proxies_enabled=false` | nginx 增加 `fastcgi_param X-Forwarded-Proto $scheme;`；`bootstrap/app.php` 启用 `$middleware->trustProxies(at: '*')`；config/app.php 置 true |
| 7 | D6 日志 | `LOG_LEVEL=debug`、`LOG_DAILY_DAYS=3` | 生产基线 `LOG_LEVEL=error`、`LOG_DAILY_DAYS=14`（config/logging.php 默认值同步） |
| 8 | F1 前端 baseURL | `.env.production` 写死 `http://localhost:8000/api` | 改为 `/api` 同源路径，nginx 反代到 Laravel |

前端 `frontend/src/api/client.js`、`vite.config.js` 同步修复（F2 统一错误体、F3 dev 代理与 Accept 头）。

## 在有 PHP 8.3 + Composer 环境的真实运行方式

```bash
composer install
cp .env.example .env         # APP_KEY 已内置演示密钥
php artisan migrate --seed   # 载入 database/data/demo-data.json 虚构数据
php artisan config:cache && php artisan route:cache
php artisan serve            # 或用 deploy/nginx-site.conf + php-fpm8.3
bash deploy.sh               # 一键部署（含 8 阶段修复动作）
bash scripts/post-deploy-verify.sh   # 部署后回归（5 项）
```

## 离线自检（无需 PHP）

```bash
node verifier/run.mjs                       # 32/32 PASS，exit 0
node verifier/run.mjs --target workspace --label workspace   # 大量失败，exit 1
```

详见 `../README.md` 与 `docs/diagnosis.md`（故障复现→修复→回归三段记录）。
