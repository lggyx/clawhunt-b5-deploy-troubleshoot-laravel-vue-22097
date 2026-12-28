<?php

/** bootstrap/app.php —— TODO(22097) 故障 D6：TrustProxies 未启用。
 *
 * 现象：nginx 做 TLS 终止后，Laravel 看到的请求协议是 http，
 * 生成的 secure cookie 与会话域不匹配，登录后跳转报 419「页面已过期」。
 * 修复目标（../task.md D6）：withMiddleware 中启用 $middleware->trustProxies(at: '*')。
 */

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware) {
        // TODO(22097): 修复 D6 —— 在这里启用 trustProxies。
    })
    ->withExceptions(function (Exceptions $exceptions) {
        //
    })->create();
