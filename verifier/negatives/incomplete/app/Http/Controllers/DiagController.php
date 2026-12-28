<?php

namespace App\Http\Controllers;

use App\Services\DeployDiagnoser;
use Illuminate\Http\JsonResponse;

/**
 * GET /api/diag —— 一次性暴露全部部署检查项，供巡检脚本消费。
 *
 * 每个检查项形如 { id, label, ok, detail, hint }；整体形如：
 *   { "status": "healthy" | "degraded", "checks": [ ... ] }
 * 只要有任意一项 ok=false，status 即为 degraded，HTTP 仍为 200。
 */
class DiagController extends Controller
{
    public function __construct(private DeployDiagnoser $diagnoser)
    {
    }

    public function show(): JsonResponse
    {
        $checks = $this->diagnoser->runChecks();
        $degraded = collect($checks)->contains(fn ($c) => ($c['ok'] ?? false) === false);

        return response()->json([
            'status' => $degraded ? 'degraded' : 'healthy',
            'checks' => $checks,
        ]);
    }
}
