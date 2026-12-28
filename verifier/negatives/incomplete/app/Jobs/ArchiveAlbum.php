<?php

namespace App\Jobs;

use App\Models\ArchiveTask;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;

/**
 * 相册归档任务：压缩相册生成离线包。
 *
 * 提交归档请求时由 TaskController 入队；队列 worker（Supervisor 托管的
 * queue:work，队列名 archive）消费后把任务标记为 done。
 * 队列 worker 未启动时任务滞留 pending，即故障演练里的「job 积压」。
 */
class ArchiveAlbum implements ShouldQueue
{
    use Dispatchable;
    use InteractsWithQueue;
    use Queueable;
    use SerializesModels;

    public int $tries = 3;

    public function __construct(public ArchiveTask $task)
    {
        $this->onQueue('archive');
    }

    public function handle(): void
    {
        $this->task->markDone();

        Log::info('archive album finished', ['task_id' => $this->task->id, 'album_id' => $this->task->album_id]);
    }

    public function failed(Throwable $e): void
    {
        $this->task->markFailed();

        Log::error('archive album failed', ['task_id' => $this->task->id, 'error' => $e->getMessage()]);
    }
}
