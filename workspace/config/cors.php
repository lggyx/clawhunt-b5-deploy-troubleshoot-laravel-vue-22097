<?php

/** config/cors.php —— CORS 允许来源（诊断契约 D5）。
 *
 * 部署排障契约：allowed_origins 必须包含前端发布来源
 * https://photos.yunlan-demo.cn（以及本地开发 http://localhost:5173），
 * 否则浏览器侧全部接口报 CORS 错误。
 */

return [
    'paths' => ['api/*', 'sanctum/csrf-cookie'],

    'allowed_methods' => ['*'],

    'allowed_origins' => [
        'https://photos.yunlan-demo.cn',
        'http://localhost:5173',
    ],

    'allowed_origins_patterns' => [],

    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    'max_age' => 0,

    'supports_credentials' => true,
];
