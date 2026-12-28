#!/usr/bin/env bash
# deploy.sh —— TODO(22097) 旧部署脚本：缺多个部署步骤（故障 D1/D2/D3/D4）。
#
# 现象：用本脚本部署 v1.4.0 后 ——
#   D1 没有任何 APP_KEY 校验/生成步骤，新机器直接 500；
#   D2 没有目录权限步骤，storage/ 属主 root、权限 755，日志写不进；
#   D4 没有重建配置缓存步骤，.env 改完 config:cache 缓存还是旧的；
#   D3 没有重启 supervisor worker 的步骤（worker 配置本身也写错命令）。
# 修复目标：见 ../task.md 的部署脚本契约（8 个阶段）。
set -euo pipefail

APP_DIR="/var/www/yunlan-photo-cloud"
cd "$APP_DIR"

echo "[1/4] 安装后端依赖"
composer install --no-dev --optimize-autoloader

echo "[2/4] 数据库迁移"
php artisan migrate --force

echo "[3/4] 前端构建"
( cd frontend && npm ci && npm run build )

echo "[4/4] 清理缓存"
php artisan config:clear
php artisan route:clear

# 修复说明文档（详见 docs/diagnosis.md）：
# 一、APP_KEY：上线前执行 php artisan key:generate --force（本脚本不重复执行，以免覆盖线上密钥）。
# 二、目录权限：storage 与 bootstrap/cache 需 775 且属主 www-data（各机器环境不同，建议手工执行）。
# 三、配置缓存：.env 变更后执行 php artisan config:cache。
# 四、队列：supervisorctl restart yunlan-horizon。
# TODO(22097): 缺 APP_KEY 校验（D1）、目录权限（D2）、
# config:cache/route:cache 重建（D4）、supervisor worker 重启（D3）。

echo "deploy.sh 结束（脚本不完整，勿用于生产）"
