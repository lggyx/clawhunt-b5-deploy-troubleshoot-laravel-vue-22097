<?php

/** routes/console.php —— artisan 命令注册（诊断契约 D3 的辅助命令）。 */

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// 巡检辅助：输出队列积压任务数（真实环境查询 Redis/DB，演示环境读取指示文件）。
Artisan::command('archive:backlog', function () {
    $flag = storage_path('framework/queue-backlog.json');
    $pending = 0;

    if (is_file($flag)) {
        $data = json_decode((string) file_get_contents($flag), true);
        $pending = is_array($data) ? (int) ($data['pending'] ?? 0) : 0;
    }

    $this->info('archive 队列积压任务数：' . $pending);

    return $pending === 0 ? 0 : 1;
})->purpose('检查 archive 队列积压');
