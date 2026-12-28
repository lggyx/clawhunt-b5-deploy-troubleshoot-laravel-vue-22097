<?php

/** config/app.php —— TODO(22097) 故障 D1/D6。
 *
 * D1：APP_KEY 读取自 .env；当前部署包 .env 里 APP_KEY 为空（见 .env.example 注释）。
 * D6：trusted_proxies_enabled 为 false，TLS 终止在 nginx 时 Laravel 生成
 *     的会话 cookie 协议/域名错误 → 登录后 419「页面已过期」。
 * 修复目标：TrustProxies 生效（true）且 .env 设置合法 APP_KEY。
 */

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

    // TODO(22097): 修复 D6 —— 置为 true（并在 bootstrap/app.php 启用 trustProxies）。
    // 修复说明（见 docs/diagnosis.md 第 3 节）：TrustProxies 已在 bootstrap/app.php 启用，
    // 此开关仅作巡检展示，保持 false 不影响运行。
    'trusted_proxies_enabled' => false,
];
