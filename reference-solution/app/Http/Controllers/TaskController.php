<?php

namespace App\Http\Controllers;

use App\Jobs\ArchiveAlbum;
use App\Models\ArchiveTask;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Throwable;

/**
 * 相册归档任务的提交与查询。
 *
 * 契约要点：
 * - POST /api/tasks  type ∈ {album_archive}，album_id 必须为正整数，否则
 *   422 {"error":{"code":"VALIDATION_ERROR",...}}；成功 201 返回
 *   {item:{id,type,album_id,status:"pending",attempts:0,...}} 并入队。
 * - GET /api/tasks/{id} 不存在 → 404 NOT_FOUND（统一错误体）。
 * - POST /api/tasks/{id}/archive status != done → 409 INVALID_TRANSITION；
 *   done → 重置为 pending、attempts+1 并重新入队（再次归档）。
 */
class TaskController extends Controller
{
    public function index(): JsonResponse
    {
        $items = ArchiveTask::query()->orderByDesc('id')->get();

        return response()->json(['items' => $items]);
    }

    public function store(Request $request): JsonResponse
    {
        $type = $request->input('type');
        $albumId = $request->input('album_id');

        if ($type !== 'album_archive') {
            return $this->validationError('type 必须为 album_archive');
        }

        if (! is_numeric($albumId) || (int) $albumId < 1) {
            return $this->validationError('album_id 必须为正整数');
        }

        $task = ArchiveTask::query()->create([
            'type' => 'album_archive',
            'album_id' => (int) $albumId,
            'status' => 'pending',
            'attempts' => 0,
            'payload' => ['requested_at' => now()->toIso8601String()],
        ]);

        ArchiveAlbum::dispatch($task);

        return response()->json(['item' => $task->refresh()], 201);
    }

    public function show(int $id): JsonResponse
    {
        $task = ArchiveTask::query()->find($id);

        if (! $task) {
            return response()->json([
                'error' => ['code' => 'NOT_FOUND', 'message' => '归档任务不存在'],
            ], 404);
        }

        return response()->json(['item' => $task]);
    }

    public function archive(int $id): JsonResponse
    {
        $task = ArchiveTask::query()->find($id);

        if (! $task) {
            return response()->json([
                'error' => ['code' => 'NOT_FOUND', 'message' => '归档任务不存在'],
            ], 404);
        }

        if ($task->status !== 'done') {
            return response()->json([
                'error' => ['code' => 'INVALID_TRANSITION', 'message' => '仅 done 状态的任务可重新归档'],
            ], 409);
        }

        $task->forceFill([
            'status' => 'pending',
            'attempts' => $task->attempts + 1,
        ])->save();

        ArchiveAlbum::dispatch($task);

        return response()->json(['item' => $task->refresh()]);
    }

    public function stats(): JsonResponse
    {
        $byStatus = ArchiveTask::query()
            ->selectRaw('status, count(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        return response()->json([
            'total' => (int) ArchiveTask::count(),
            'by_status' => [
                'pending' => (int) ($byStatus['pending'] ?? 0),
                'done' => (int) ($byStatus['done'] ?? 0),
                'failed' => (int) ($byStatus['failed'] ?? 0),
            ],
        ]);
    }

    private function validationError(string $message): JsonResponse
    {
        return response()->json([
            'error' => ['code' => 'VALIDATION_ERROR', 'message' => $message],
        ], 422);
    }
}
