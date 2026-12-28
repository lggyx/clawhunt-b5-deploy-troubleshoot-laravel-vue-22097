<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Throwable;

/**
 * GET /api/health —— 部署验收用的最小健康检查端点。
 *
 * 返回结构（部署排障契约的一部分）：
 *   { "status": "ok", "app": "yunlan-photo-cloud", "env": <APP_ENV>, "version": "1.4.0" }
 *
 * 任一异常都不得把堆栈直接抛给客户端：统一降级为 500 {"status":"error"}，
 * 便于 nginx/负载均衡层据此摘除节点。
 */
class HealthController extends Controller
{
    public function show(): JsonResponse
    {
        try {
            // config 缓存过期或 .env 缺失时 config() 取值会异常，这里兜底。
            $env = config('app.env', 'unknown');

            return response()->json([
                'status' => 'ok',
                'app' => 'yunlan-photo-cloud',
                'env' => $env,
                'version' => '1.4.0',
            ]);
        } catch (Throwable $e) {
            return response()->json(['status' => 'error'], 500);
        }
    }
}
