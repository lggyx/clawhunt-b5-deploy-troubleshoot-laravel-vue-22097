<?php

/** bootstrap/app.php —— Laravel 11 应用引导（TrustProxies 在此声明，诊断契约 D6）。
 *
 * 部署排障契约：应用必须信任反向代理传递的 X-Forwarded-For /
 * X-Forwarded-Proto 头，否则 nginx TLS 终止后 Laravel 生成的
 * secure cookie 域名/协议错误，登录页报 419「页面已过期」。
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
        $middleware->trustProxies(at: '*');
    })
    ->withExceptions(function (Exceptions $exceptions) {
        //
    })->create();
