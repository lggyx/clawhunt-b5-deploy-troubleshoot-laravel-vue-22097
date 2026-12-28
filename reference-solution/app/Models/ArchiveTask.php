<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

/**
 * 归档任务表 tasks 对应的 Eloquent 模型。
 *
 * 字段：id, type, album_id, payload, status, attempts, created_at, updated_at
 * status 取值：pending / done / failed
 */
class ArchiveTask extends Model
{
    use HasFactory;

    protected $fillable = [
        'type',
        'album_id',
        'payload',
        'status',
        'attempts',
    ];

    protected $casts = [
        'payload' => 'array',
        'attempts' => 'integer',
    ];

    public function markDone(): void
    {
        $this->forceFill(['status' => 'done'])->save();
    }

    public function markFailed(): void
    {
        $this->forceFill([
            'status' => 'failed',
            'attempts' => $this->attempts + 1,
        ])->save();
    }
}
