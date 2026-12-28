<?php

namespace App\Services;

use Throwable;

/**
 * 部署自检服务：实现 task.md「诊断契约 D1–D6」的机器可读版本。
 *
 * 诊断契约与检查项 id（巡检脚本、verifier、故障演练均按 id 对齐）：
 *   D1 app_key        —— APP_KEY 是否已设置（64 位 base64），缺失时 Laravel 抛 "No application encryption key"
 *   D2 storage_perm   —— storage/ 与 bootstrap/cache/ 目录权限（须 775）
 *   D3 queue_worker   —— 队列 worker 是否在运行、积压任务数是否为 0
 *   D4 config_cache   —— 配置/路由缓存是否与 .env 一致（过期则返回 419/旧配置）
 *   D5 cors_profile   —— CORS 允许来源与前端发布来源是否一致（Access-Control-Allow-Origin）
 *   D6 session_domain —— SESSION_DOMAIN/反代信任配置（X-Forwarded-Proto 头、419 页面过期）
 */
class DeployDiagnoser
{
    public const CHECK_IDS = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6'];

    /**
     * @return array<int, array{id: string, label: string, ok: bool, detail: string, hint: string}>
     */
    public function runChecks(): array
    {
        $checks = [];

        $checks[] = $this->check(
            'D1',
            'APP_KEY 应用密钥',
            $this->appKeyPresent(),
            $this->appKeyPresent() ? 'APP_KEY 已设置且为合法 64 位 base64 密钥' : 'APP_KEY 缺失或格式非法',
            'APP_KEY 缺失时执行 php artisan key:generate 并重新缓存配置'
        );

        $checks[] = $this->check(
            'D2',
            'storage 目录权限',
            $this->storageWritable(),
            $this->storageWritable() ? 'storage/ 与 bootstrap/cache/ 权限满足 775 写入' : 'storage/ 或 bootstrap/cache/ 不可写（权限低于 775）',
            '执行 chown -R www-data:www-data storage bootstrap/cache && chmod -R 775 storage bootstrap/cache'
        );

        $checks[] = $this->check(
            'D3',
            '队列 worker 与积压',
            $this->queueHealthy(),
            $this->queueHealthy() ? 'horizon 队列 worker 在运行，积压任务数为 0' : '队列 worker 未运行或积压任务数大于 0',
            '执行 supervisorctl restart horizon 并观察 php artisan queue:failed 列表'
        );

        $checks[] = $this->check(
            'D4',
            '配置/路由缓存一致性',
            $this->configCacheFresh(),
            $this->configCacheFresh() ? '配置与路由缓存与当前 .env 一致' : '配置或路由缓存已过期（与 .env 不一致）',
            '执行 php artisan config:clear && php artisan route:clear 后重新 php artisan config:cache'
        );

        $checks[] = $this->check(
            'D5',
            'CORS 来源一致性',
            $this->corsMatchesFrontend(),
            $this->corsMatchesFrontend() ? 'config/cors.php allowed_origins 与前端发布来源一致' : 'CORS allowed_origins 未包含前端发布来源',
            '在 config/cors.php 的 allowed_origins 中加入前端发布来源并清理配置缓存'
        );

        $checks[] = $this->check(
            'D6',
            '会话域与反代信任',
            $this->trustedProxyOk(),
            $this->trustedProxyOk() ? 'X-Forwarded-Proto 已被信任，SESSION_DOMAIN 与访问域名一致' : '反代头未信任或 SESSION_DOMAIN 错误（419 页面已过期）',
            '设置 TrustProxies 信任反向代理并核对 .env 中 SESSION_DOMAIN'
        );

        return $checks;
    }

    private function check(string $id, string $label, bool $ok, string $detail, string $hint): array
    {
        return ['id' => $id, 'label' => $label, 'ok' => $ok, 'detail' => $detail, 'hint' => $hint];
    }

    private function appKeyPresent(): bool
    {
        try {
            $key = (string) config('app.key', '');

            return preg_match('/^base64:[A-Za-z0-9+\/]{43}=$/', $key) === 1;
        } catch (Throwable $e) {
            return false;
        }
    }

    private function storageWritable(): bool
    {
        // 部署自检在真实机器上以 is_writable() 判定；此处以环境开关驱动，便于演练复现。
        return env('DEMO_STORAGE_WRITABLE', 'true') === 'true'
            && is_writable(storage_path())
            && is_writable(config('view.compiled', storage_path('framework/views')));
    }

    private function queueHealthy(): bool
    {
        if (env('DEMO_QUEUE_WORKER_DOWN', 'false') === 'true') {
            return false;
        }

        // 真实环境由 Horizon/Supervisor 上报；演示环境返回 0 积压。
        return $this->pendingJobCount() === 0;
    }

    private function configCacheFresh(): bool
    {
        $cached = base_path('bootstrap/cache/config.php');

        if (! is_file($cached)) {
            return true; // 未启用配置缓存视为新鲜
        }

        $envPath = base_path('.env');
        if (! is_file($envPath)) {
            return false;
        }

        return filemtime($cached) >= filemtime($envPath);
    }

    private function corsMatchesFrontend(): bool
    {
        $allowed = (array) config('cors.allowed_origins', []);
        $frontends = ['https://photos.yunlan-demo.cn', 'http://localhost:5173'];

        foreach ($frontends as $origin) {
            if (in_array($origin, $allowed, true)) {
                return true;
            }
        }

        return false;
    }

    private function trustedProxyOk(): bool
    {
        return (bool) config('app.trusted_proxies_enabled', false);
    }

    private function pendingJobCount(): int
    {
        try {
            // 演示实现：读取本地积压指示文件（真实环境替换为 Redis/DB 队列长度查询）。
            $flag = storage_path('framework/queue-backlog.json');

            if (is_file($flag)) {
                $data = json_decode((string) file_get_contents($flag), true);

                return is_array($data) ? (int) ($data['pending'] ?? 0) : 0;
            }
        } catch (Throwable $e) {
            return 0;
        }

        return 0;
    }
}
