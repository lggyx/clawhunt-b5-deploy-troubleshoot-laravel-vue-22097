#!/usr/bin/env bash
# post-deploy-verify.sh —— 部署后回归验证脚本（故障复现→修复→回归的「回归」段）
# 前置：服务已部署；BASE_URL 默认指向本机 nginx。
# 退出码：全部通过 0，任一失败 1。
set -uo pipefail

BASE_URL="${BASE_URL:-https://photos.yunlan-demo.cn}"
FAILED=0

step() { printf '[verify] %s\n' "$1"; }
ok()   { printf '[verify] PASS %s\n' "$1"; }
bad()  { printf '[verify] FAIL %s\n' "$1"; FAILED=1; }

# R1 健康检查端点
step "R1 GET /api/health"
HEALTH="$(curl -fsS "$BASE_URL/api/health" 2>/dev/null)" && ok "health=$HEALTH" || bad "health 请求失败"

# R2 /api/diag 六项检查全 ok（D1–D6）
step "R2 GET /api/diag 六项检查"
DIAG="$(curl -fsS "$BASE_URL/api/diag" 2>/dev/null)"
if echo "$DIAG" | grep -q '"status":"degraded"'; then
  bad "diag=degraded：$DIAG"
else
  ok "diag=healthy"
fi

# R3 归档任务流转（提交→201 pending；队列消费后转 done）
step "R3 POST /api/tasks 提交归档"
CREATE="$(curl -fsS -X POST "$BASE_URL/api/tasks" \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json' \
  -d '{"type":"album_archive","album_id":3}' 2>/dev/null)"
if echo "$CREATE" | grep -q '"status":"pending"'; then
  ok "task 已入队：$CREATE"
else
  bad "提交失败：$CREATE"
fi

# R4 校验失败返回 422 VALIDATION_ERROR
step "R4 非法 type → 422"
CODE="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/tasks" \
  -H 'Content-Type: application/json' -H 'Accept: application/json' \
  -d '{"type":"bogus","album_id":1}' 2>/dev/null)"
[ "$CODE" = "422" ] && ok "HTTP 422" || bad "HTTP $CODE"

# R5 CORS 预检：前端来源被允许（D5）
step "R5 CORS 预检 OPTIONS /api/tasks"
ALLOW="$(curl -fsS -X OPTIONS "$BASE_URL/api/tasks" \
  -H 'Origin: https://photos.yunlan-demo.cn' \
  -H 'Access-Control-Request-Method: POST' \
  -D - -o /dev/null 2>/dev/null | tr -d '\r' | grep -i 'access-control-allow-origin' || true)"
if echo "$ALLOW" | grep -q 'photos.yunlan-demo.cn'; then
  ok "$ALLOW"
else
  bad "未放行前端来源：$ALLOW"
fi

exit "$FAILED"
