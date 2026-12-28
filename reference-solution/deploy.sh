#!/usr/bin/env bash
# deploy.sh —— 云岚照片云部署脚本（修复后版本，8 阶段）
# 对应 ../task.md 部署脚本契约：依赖安装 → APP_KEY 校验（D1）→ 目录权限（D2）→
# 数据库迁移与种子 → 前端构建 → 配置/路由缓存重建（D4）→ supervisor worker 重启（D3）→ 部署后回归。
# 用法：bash deploy.sh
set -euo pipefail

APP_DIR="/var/www/yunlan-photo-cloud"
cd "$APP_DIR"

echo "[1/8] 安装后端依赖"
composer install --no-dev --optimize-autoloader

echo "[2/8] 校验 APP_KEY（修复 D1）"
if grep -q '^APP_KEY=base64:.\{43\}=$' .env; then
  echo "      APP_KEY 已设置"
else
  php artisan key:generate --force
  echo "      已生成 APP_KEY"
fi

echo "[3/8] 修正目录权限（修复 D2）"
chown -R www-data:www-data storage bootstrap/cache
chmod -R 775 storage bootstrap/cache

echo "[4/8] 数据库迁移与种子"
php artisan migrate --force
php artisan db:seed --force

echo "[5/8] 前端构建"
( cd frontend && npm ci && npm run build )

echo "[6/8] 重建配置/路由缓存（修复 D4）"
php artisan config:clear
php artisan route:clear
php artisan config:cache
php artisan route:cache

echo "[7/8] 重启队列 worker（修复 D3）"
supervisorctl reread
supervisorctl update
supervisorctl restart yunlan-horizon

echo "[8/8] 部署后回归验证"
if bash scripts/post-deploy-verify.sh; then
  echo "部署完成，回归验证通过。"
else
  echo "部署完成，但回归验证存在失败项，请检查 scripts/post-deploy-verify.sh 输出。" >&2
  exit 1
fi
