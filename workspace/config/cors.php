<?php

/** config/cors.php —— TODO(22097) 故障 D5：CORS 来源配置。
 *
 * 现象：allowed_origins 配成 ['*'] 且 supports_credentials=true，
 * 浏览器拒绝携带凭证的跨域响应（Access-Control-Allow-Origin 不能为 *）。
 * 修复目标（../task.md D5）：allowed_origins 显式列出前端发布来源
 * https://photos.yunlan-demo.cn 与本地开发 http://localhost:5173。
 */

return [
    'paths' => ['api/*', 'sanctum/csrf-cookie'],

    'allowed_methods' => ['*'],

    // TODO(22097): 修复 D5 —— 不得为 ['*']（与 supports_credentials=true 非法组合）。
    'allowed_origins' => ['*'],

    'allowed_origins_patterns' => [],

    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    'max_age' => 0,

    'supports_credentials' => true,
];
