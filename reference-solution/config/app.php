<?php

/** config/app.php —— 应用配置（诊断契约 D1/D6）。 */

return [
    'name' => env('APP_NAME', '云岚照片云'),
    'env' => env('APP_ENV', 'production'),
    'debug' => (bool) env('APP_DEBUG', false),
    'url' => env('APP_URL', 'https://photos.yunlan-demo.cn'),
    'timezone' => 'Asia/Shanghai',
    'locale' => 'zh_CN',
    'fallback_locale' => 'en',
    'key' => env('APP_KEY'),
    'cipher' => 'AES-256-CBC',
    'maintenance' => [
        'driver' => env('APP_MAINTENANCE_DRIVER', 'file'),
    ],

    // 诊断契约 D6：TrustProxies 是否启用（bootstrap/app.php 里通过
    // $middleware->trustProxies(at: '*') 打开；此处只作为巡检可见开关）。
    'trusted_proxies_enabled' => true,
];
