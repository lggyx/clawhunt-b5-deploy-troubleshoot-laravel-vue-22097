<?php

/** config/logging.php —— TODO(22097) 故障 D6：生产日志级别与滚动天数。
 *
 * 现象：LOG_LEVEL 默认 debug，生产环境调试堆栈刷屏；
 * LOG_DAILY_DAYS=3，排障取证日志三天就被滚动删除。
 * 修复目标（../task.md D6）：默认级别 error、滚动天数 14。
 */

use Monolog\Handler\NullHandler;
use Monolog\Handler\StreamHandler;

// TODO(22097): 修复 —— 生产默认级别应为 error。
$logLevel = env('LOG_LEVEL', 'debug');

return [
    'default' => env('LOG_CHANNEL', 'stack'),

    'deprecations' => [
        'channel' => env('LOG_DEPRECATIONS_CHANNEL', 'null'),
        'trace' => false,
    ],

    'channels' => [
        'stack' => [
            'driver' => 'stack',
            'channels' => ['daily'],
            'ignore_exceptions' => false,
        ],

        'daily' => [
            'driver' => 'daily',
            'path' => storage_path('logs/laravel.log'),
            'level' => $logLevel,
            // TODO(22097): 修复 —— 滚动天数应为 14。
            'days' => env('LOG_DAILY_DAYS', 3),
            'replace_placeholders' => true,
        ],

        'stderr' => [
            'driver' => 'monolog',
            'level' => $logLevel,
            'handler' => StreamHandler::class,
            'formatter' => env('LOG_STDERR_FORMATTER'),
            'with' => [
                'stream' => 'php://stderr',
                'level' => $logLevel,
            ],
            'processors' => [Monolog\Processor\PsrLogMessageProcessor::class],
        ],

        'null' => [
            'driver' => 'monolog',
            'handler' => NullHandler::class,
        ],

        'emergency' => [
            'path' => storage_path('logs/laravel.log'),
        ],
    ],
];
