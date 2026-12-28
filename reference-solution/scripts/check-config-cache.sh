#!/usr/bin/env bash
# check-config-cache.sh —— 配置缓存新鲜度自检（诊断契约 D4）
# 断言：bootstrap/cache/config.php 的 mtime 不早于 .env 的 mtime。
# 退出码：新鲜 0；过期/缺失视情形 0（未启用缓存不算故障）或 1（缓存过期）。
set -uo pipefail

APP_DIR="${APP_DIR:-/var/www/yunlan-photo-cloud}"
ENV_FILE="$APP_DIR/.env"
CACHE_FILE="$APP_DIR/bootstrap/cache/config.php"

if [ ! -f "$CACHE_FILE" ]; then
  echo "[config-cache] 未启用配置缓存（bootstrap/cache/config.php 不存在），视为新鲜。"
  exit 0
fi

if [ ! -f "$ENV_FILE" ]; then
  echo "[config-cache] 异常：.env 不存在。" >&2
  exit 1
fi

ENV_MTIME="$(stat -c %Y "$ENV_FILE" 2>/dev/null || stat -f %m "$ENV_FILE")"
CACHE_MTIME="$(stat -c %Y "$CACHE_FILE" 2>/dev/null || stat -f %m "$CACHE_FILE")"

if [ "$CACHE_MTIME" -ge "$ENV_MTIME" ]; then
  echo "[config-cache] PASS：配置缓存 mtime($CACHE_MTIME) >= .env mtime($ENV_MTIME)，缓存新鲜。"
  exit 0
fi

echo "[config-cache] FAIL：配置缓存早于 .env 最近修改（缓存 $CACHE_MTIME < .env $ENV_MTIME）。" >&2
echo "[config-cache] 修复：php artisan config:clear && php artisan config:cache" >&2
exit 1
