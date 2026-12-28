// 独立离线验收 verifier（Laravel + Vue 部署排障 · ClawHunt 22097）
//
// 设计原则（离线契约自检型，参考 19070 的做法）：
//   1. 不依赖 PHP / Composer / 运行中的服务 —— 本机无 PHP 也可确定性复现。
//   2. 只读取被测目录的「种子数据 + 配置 + 部署脚本 + 前端配置」，
//      按 task.md 的诊断契约（D1–D6、F1–F3）与部署脚本契约做静态断言；
//      不绑定参考解的目录名以外的任何实现细节（对任何按契约修复的实现同样适用）。
//   3. 三类被测对象应有明确区分度：reference-solution 全过；
//      未修复 workspace 大量失败；「只写文档不改配置」的规避实现大量失败。
//
// 用法：
//   node verifier/run.mjs                                  # 默认验收 reference-solution
//   node verifier/run.mjs --target workspace --label workspace
//   node verifier/run.mjs --target verifier/negatives/hardcoded --label hardcoded
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const targetArg = arg('target', 'reference-solution');
const target = path.resolve(root, targetArg);
const label = arg('label', targetArg);

let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('PASS  ' + name);
  } catch (e) {
    failed += 1;
    failures.push(name + ': ' + e.message);
    console.log('FAIL  ' + name + ' - ' + e.message);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}

function read(rel) {
  return fs.readFileSync(path.join(target, rel), 'utf8');
}

function has(rel) {
  return fs.existsSync(path.join(target, rel));
}

function readJson(rel) {
  return JSON.parse(read(rel));
}

// ---------- 0. 被测目录存在性 ----------

if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
  console.log('FATAL 被测目录不存在: ' + target);
  process.exit(2);
}

console.log('=== 验收对象: ' + label + ' (' + targetArg + ') ===');
console.log('\n=== A. 种子数据与配置自洽 ===');

// ---------- A 组：种子数据与配置自洽 ----------

test('A1 诊断契约三端点源码存在（health/diag/tasks 控制器 + api 路由）', () => {
  assert(has('routes/api.php'), '缺少 routes/api.php');
  for (const f of ['app/Http/Controllers/HealthController.php', 'app/Http/Controllers/DiagController.php', 'app/Http/Controllers/TaskController.php']) {
    assert(has(f), '缺少 ' + f);
  }
  const api = read('routes/api.php');
  assert(api.includes("/health'"), 'api 路由未注册 /health');
  assert(api.includes("/diag'"), 'api 路由未注册 /diag');
  assert(api.includes("/tasks'"), 'api 路由未注册 /tasks');
});

test('A2 种子数据 demo-data.json 合法且纯虚构（albums/photos/tasks 齐备）', () => {
  assert(has('database/data/demo-data.json'), '缺少 database/data/demo-data.json');
  const data = readJson('database/data/demo-data.json');
  for (const key of ['albums', 'photos', 'tasks']) {
    assert(Array.isArray(data[key]) && data[key].length > 0, key + ' 必须为非空数组');
  }
  const albumIds = new Set(data.albums.map((a) => a.id));
  for (const p of data.photos) {
    assert(albumIds.has(p.album_id), `照片 ${p.id} 的 album_id=${p.album_id} 无对应相册`);
  }
  const ids = data.tasks.map((t) => t.id);
  assert(new Set(ids).size === ids.length, 'tasks id 不唯一');
  for (const t of data.tasks) {
    assert(albumIds.has(t.album_id), `任务 ${t.id} 的 album_id=${t.album_id} 无对应相册`);
    assert(['pending', 'done', 'failed'].includes(t.status), `任务 ${t.id} status=${t.status} 非法`);
  }
  const blob = JSON.stringify(data);
  assert(!/1[3-9]\d{9}/.test(blob), '种子数据疑似含真实手机号');
  assert(!blob.includes('password') && !blob.includes('token'), '种子数据不得含凭证类字段');
});

test('A3 迁移与种子器存在且表结构与模型对齐', () => {
  const migDir = path.join(target, 'database/migrations');
  assert(fs.existsSync(migDir), '缺少 database/migrations');
  const migs = fs.readdirSync(migDir).filter((f) => f.endsWith('.php'));
  assert(migs.length >= 1, '至少一个迁移文件');
  const migBlob = migs.map((f) => fs.readFileSync(path.join(migDir, f), 'utf8')).join('\n');
  assert(migBlob.includes("'tasks'"), '迁移未建 tasks 表');
  assert(migBlob.includes("'photos'"), '迁移未建 photos 表');
  assert(migBlob.includes("'status'") && migBlob.includes("'attempts'"), 'tasks 表缺 status/attempts 字段');
  assert(has('database/seeders/DemoDataSeeder.php'), '缺少 DemoDataSeeder');
  assert(read('database/seeders/DemoDataSeeder.php').includes('demo-data.json'), '种子器未接 demo-data.json');
});

test('A4 .env.example 生产基线齐全（无真实凭证，凭证位为空/演示值）', () => {
  assert(has('.env.example'), '缺少 .env.example');
  const env = read('.env.example');
  for (const key of ['APP_ENV', 'APP_KEY', 'DB_HOST', 'QUEUE_CONNECTION', 'SESSION_DRIVER', 'LOG_LEVEL']) {
    assert(new RegExp('^' + key + '=', 'm').test(env), '.env.example 缺少 ' + key);
  }
  assert(env.includes('QUEUE_CONNECTION=redis'), 'QUEUE_CONNECTION 应为 redis（诊断契约 D3）');
  assert(!/[A-Za-z0-9]{16,}=.{20,}/.test(env.replace(/^APP_KEY=.*$/m, '')), '.env.example 疑似含真实密钥');
});

test('A5 DeployDiagnoser 实现诊断契约 D1–D6 的六个检查项', () => {
  assert(has('app/Services/DeployDiagnoser.php'), '缺少 DeployDiagnoser');
  const svc = read('app/Services/DeployDiagnoser.php');
  for (const id of ['D1', 'D2', 'D3', 'D4', 'D5', 'D6']) {
    assert(svc.includes("'" + id + "'"), 'DeployDiagnoser 缺少检查项 ' + id);
  }
  for (const kw of ['app_key', 'storage_perm', 'queue_worker', 'config_cache', 'cors_profile', 'session_domain']) {
    assert(svc.includes(kw), 'DeployDiagnoser 缺少契约 id ' + kw);
  }
});

test('A6 DiagController 输出 degraded/healthy 状态聚合', () => {
  const ctrl = read('app/Http/Controllers/DiagController.php');
  assert(ctrl.includes('degraded'), 'DiagController 缺少 degraded 聚合');
  assert(ctrl.includes('checks'), 'DiagController 缺少 checks 字段');
});

console.log('\n=== B. 部署排障诊断契约（D1–D6 修复态断言） ===');

// ---------- B 组：D1–D6 修复态 ----------

test('B1 [D1] APP_KEY 已设置为合法 64 位 base64 密钥（43 位 + =）', () => {
  const env = read('.env.example');
  const m = env.match(/^APP_KEY=base64:([A-Za-z0-9+/]{43}=)$/m);
  assert(m, 'APP_KEY 必须为 base64: + 43 位 base64 + = 的完整密钥，实际: ' +
    (env.match(/^APP_KEY=.*$/m) || ['(缺失)'])[0]);
  const decoded = Buffer.from(m[1], 'base64');
  assert(decoded.length === 32, 'APP_KEY 解码后必须为 32 字节，实际 ' + decoded.length);
});

test('B2 [D1] deploy.sh 含 APP_KEY 校验/生成阶段', () => {
  const script = read('deploy.sh');
  assert(/APP_KEY=base64:\.\{43\}=\$/.test(script) || script.includes('key:generate'),
    'deploy.sh 缺少 APP_KEY 校验（grep APP_KEY 格式）或 key:generate 兜底');
  assert(script.includes('key:generate'), 'deploy.sh 缺少 key:generate 兜底');
});

test('B3 [D2] 目录权限修复：storage/bootstrap/cache 775 + www-data 属主', () => {
  const script = read('deploy.sh');
  assert(script.includes('chmod -R 775 storage bootstrap/cache'), 'deploy.sh 缺少 chmod -R 775 storage bootstrap/cache');
  assert(script.includes('chown -R www-data:www-data storage bootstrap/cache'), 'deploy.sh 缺少 chown www-data');
  const env = read('.env.example');
  assert(env.includes('DEMO_STORAGE_WRITABLE=true'), '演示开关 DEMO_STORAGE_WRITABLE 应为 true（修复态）');
});

test('B4 [D3] supervisor worker 命令为真实存在的 artisan 子命令', () => {
  assert(has('deploy/supervisor/horizon.conf'), '缺少 deploy/supervisor/horizon.conf');
  const conf = read('deploy/supervisor/horizon.conf');
  const m = conf.match(/^command=(.*)$/m);
  assert(m, 'horizon.conf 缺少 command= 行');
  const cmd = m[1].trim();
  assert(cmd.endsWith('artisan horizon'), 'worker 命令必须以 "artisan horizon" 结尾（horizon:work 不存在），实际: ' + cmd);
  assert(!cmd.includes('horizon:work'), 'worker 命令不得包含不存在的 horizon:work');
  assert(conf.includes('autostart=true') && conf.includes('autorestart=true'),
    'worker 必须配置 autostart/autorestart');
});

test('B5 [D3] deploy.sh 含 supervisor reread/update/restart 阶段', () => {
  const script = read('deploy.sh');
  for (const step of ['supervisorctl reread', 'supervisorctl update', 'supervisorctl restart yunlan-horizon']) {
    assert(script.includes(step), 'deploy.sh 缺少 ' + step);
  }
});

test('B6 [D3] 演示开关 DEMO_QUEUE_WORKER_DOWN=false（worker 恢复运行）', () => {
  const env = read('.env.example');
  assert(env.includes('DEMO_QUEUE_WORKER_DOWN=false'), 'DEMO_QUEUE_WORKER_DOWN 应为 false');
});

test('B7 [D4] deploy.sh 先 clear 再重建 config/route 缓存（顺序正确）', () => {
  const script = read('deploy.sh');
  const ci = script.indexOf('php artisan config:clear');
  const cc = script.indexOf('php artisan config:cache');
  const ri = script.indexOf('php artisan route:clear');
  const rc = script.indexOf('php artisan route:cache');
  assert(ci >= 0 && cc >= 0 && ri >= 0 && rc >= 0, 'deploy.sh 缺少 config/route clear+cache 四条命令');
  assert(ci < cc && ri < rc, '必须先 clear 后 cache（否则旧缓存仍在），顺序错误');
  assert(script.includes('scripts/post-deploy-verify.sh'), 'deploy.sh 末位应调用部署后回归脚本');
});

test('B8 [D4] 配置缓存新鲜度自检脚本存在且断言 mtime 关系', () => {
  assert(has('scripts/check-config-cache.sh'), '缺少 scripts/check-config-cache.sh');
  const sh = read('scripts/check-config-cache.sh');
  assert(sh.includes('config.php'), '自检脚本未指向 bootstrap/cache/config.php');
  assert(sh.includes('.env'), '自检脚本未对比 .env');
  assert(/CACHE_MTIME.*-ge.*ENV_MTIME|ENV_MTIME.*-gt.*CACHE_MTIME/.test(sh.replace(/\s+/g, ' ')),
    '自检脚本未做 mtime >= 断言');
});

test('B9 [D5] CORS allowed_origins 显式列出前端来源，弃用 "*" 组合', () => {
  assert(has('config/cors.php'), '缺少 config/cors.php');
  const cors = read('config/cors.php');
  assert(cors.includes("'https://photos.yunlan-demo.cn'"), "allowed_origins 缺少前端发布来源 https://photos.yunlan-demo.cn");
  assert(cors.includes("'http://localhost:5173'"), "allowed_origins 缺少本地开发来源 http://localhost:5173");
  assert(!cors.includes("'allowed_origins' => [\n        '*',"), "allowed_origins 不得为 ['*'] 与 supports_credentials=true 的非法组合");
});

test('B10 [D6] nginx 反代传递 X-Forwarded-Proto', () => {
  assert(has('deploy/nginx-site.conf'), '缺少 deploy/nginx-site.conf');
  const nginx = read('deploy/nginx-site.conf');
  assert(nginx.includes('fastcgi_param X-Forwarded-Proto $scheme;'),
    'nginx 未把 X-Forwarded-Proto 传给 FastCGI（419 根因之一）');
  assert(!/^\s*#\s*fastcgi_param X-Forwarded-Proto/m.test(nginx),
    'X-Forwarded-Proto 不得停留在注释状态（注释敷衍 = 未修复）');
});

test('B11 [D6] TrustProxies 已启用（bootstrap/app.php + config/app.php）', () => {
  const boot = read('bootstrap/app.php');
  assert(boot.includes('$middleware->trustProxies(at: \'*\')'),
    'bootstrap/app.php 未启用 $middleware->trustProxies');
  assert(!/^\s*\/\/\s*\$middleware->trustProxies/m.test(boot), 'trustProxies 不得停留在注释状态');
  const app = read('config/app.php');
  assert(app.includes("'trusted_proxies_enabled' => true"),
    "config/app.php 的 trusted_proxies_enabled 应为 true");
});

test('B12 [D6] 生产日志基线：LOG_LEVEL=error 且滚动 14 天（配置 + logging.php 默认值）', () => {
  const env = read('.env.example');
  assert(env.includes('LOG_LEVEL=error'), '.env.example LOG_LEVEL 应为 error，实际见文件');
  assert(!env.includes('LOG_LEVEL=debug'), '.env.example 不得保留 LOG_LEVEL=debug');
  assert(env.includes('LOG_DAILY_DAYS=14'), '.env.example LOG_DAILY_DAYS 应为 14');
  const logging = read('config/logging.php');
  assert(/env\('LOG_LEVEL',\s*'error'\)/.test(logging), "logging.php 默认级别应为 'error'");
  assert(/env\('LOG_DAILY_DAYS',\s*14\)/.test(logging), 'logging.php 默认滚动天数应为 14');
});

console.log('\n=== C. 前端代理/环境变量契约（F1–F3） ===');

// ---------- C 组：F1–F3 ----------

test('C1 [F1] .env.production 的 VITE_API_BASE_URL 为同源 /api（无 localhost 硬编码）', () => {
  assert(has('frontend/.env.production'), '缺少 frontend/.env.production');
  const env = read('frontend/.env.production');
  assert(/VITE_API_BASE_URL=\/api\s*$/m.test(env), 'VITE_API_BASE_URL 必须为 /api（同源相对路径）');
  assert(!env.includes('http://localhost:8000'), '生产配置不得硬编码 http://localhost:8000');
});

test('C2 [F1] 前端 API 客户端从 import.meta.env 取 baseURL，不硬编码', () => {
  const client = read('frontend/src/api/client.js');
  assert(client.includes('import.meta.env.VITE_API_BASE_URL'), 'client.js 未从 import.meta.env 读 baseURL');
  assert(!/http:\/\/localhost:8000/.test(client.replace(/\/\/[^\n]*/g, '')),
    'client.js 代码（去注释后）不得硬编码 localhost:8000');
});

test('C3 [F2] 前端统一错误解析：非 2xx 抛出带 code/message 的错误', () => {
  const client = read('frontend/src/api/client.js');
  assert(client.includes('!res.ok'), 'client.js 缺少 !res.ok 分支');
  assert(client.includes('error.code') && client.includes('error.message'),
    'client.js 未解析统一错误体 error.code/error.message');
  assert(client.includes("Accept: 'application/json'") || client.includes("'Accept': 'application/json'"),
    'client.js 请求应携带 Accept: application/json（F3）');
});

test('C4 [F3] vite dev 代理 /api → 本机 Laravel', () => {
  assert(has('frontend/vite.config.js'), '缺少 vite.config.js');
  const vite = read('frontend/vite.config.js');
  assert(vite.includes("'/api'"), 'vite.config.js 未代理 /api');
  assert(vite.includes('http://localhost:8000'), 'vite dev 代理应指向本机 8000（dev 代理允许 localhost）');
  assert(vite.includes('vue()'), 'vite.config.js 应启用 vue 插件');
});

console.log('\n=== D. 部署脚本步骤与回归契约 ===');

// ---------- D 组：部署脚本步骤 ----------

test('D1 deploy.sh 完整 8 阶段：composer/key/perm/migrate/build/cache/supervisor/verify', () => {
  const script = read('deploy.sh');
  for (const step of ['composer install', 'php artisan migrate', 'npm ci', 'npm run build',
    'php artisan db:seed', 'php artisan config:cache', 'php artisan route:cache']) {
    assert(script.includes(step), 'deploy.sh 缺少步骤: ' + step);
  }
});

test('D2 deploy.sh 幂等安全：set -euo pipefail + APP_DIR 锚定', () => {
  const script = read('deploy.sh');
  assert(script.includes('set -euo pipefail'), 'deploy.sh 应使用 set -euo pipefail（任一步失败即中止）');
  assert(script.includes('cd "$APP_DIR"'), 'deploy.sh 应锚定 APP_DIR');
});

test('D3 部署后回归脚本覆盖 health/diag/提交/422/CORS 五项', () => {
  assert(has('scripts/post-deploy-verify.sh'), '缺少 scripts/post-deploy-verify.sh');
  const sh = read('scripts/post-deploy-verify.sh');
  assert(sh.includes('/api/health'), '回归脚本未检查 /api/health');
  assert(sh.includes('/api/diag'), '回归脚本未检查 /api/diag');
  assert(sh.includes('POST') && sh.includes('/api/tasks'), '回归脚本未提交归档任务');
  assert(sh.includes('422'), '回归脚本未断言非法 type → 422');
  assert(sh.includes('Access-Control-Allow-Origin') || sh.includes('access-control-allow-origin'),
    '回归脚本未做 CORS 预检');
});

test('D4 诊断/巡检三段取证文档存在且含复现→修复→回归', () => {
  assert(has('docs/diagnosis.md'), '缺少 docs/diagnosis.md');
  const doc = read('docs/diagnosis.md');
  for (const kw of ['故障复现', '修复', '回归', 'D1', 'D6', 'F1']) {
    assert(doc.includes(kw), 'docs/diagnosis.md 缺少章节/关键词: ' + kw);
  }
});

console.log('\n=== E. 回归断言（业务代码未被破坏 + 反规避） ===');

// ---------- E 组：回归 ----------

test('E1 业务层完好：TaskController 状态流转/校验/统一错误体未被破坏', () => {
  const ctrl = read('app/Http/Controllers/TaskController.php');
  for (const kw of ['VALIDATION_ERROR', 'NOT_FOUND', 'INVALID_TRANSITION', '409', '422', 'ArchiveAlbum::dispatch']) {
    assert(ctrl.includes(kw), 'TaskController 缺少契约要素: ' + kw);
  }
  assert(ctrl.includes("status' => 'pending'"), '新建任务初始状态应为 pending');
});

test('E2 队列任务类完好：ArchiveAlbum 指定 archive 队列且可重试', () => {
  const job = read('app/Jobs/ArchiveAlbum.php');
  assert(job.includes("onQueue('archive')"), 'ArchiveAlbum 未入 archive 队列');
  assert(job.includes('$tries = 3'), 'ArchiveAlbum 缺少重试次数');
  assert(job.includes('ShouldQueue'), 'ArchiveAlbum 未实现 ShouldQueue');
});

test('E3 队列配置默认 redis 且与 .env 一致（config/queue.php）', () => {
  const queue = read('config/queue.php');
  assert(queue.includes("env('QUEUE_CONNECTION', 'redis')"), "queue.php 默认连接应为 env('QUEUE_CONNECTION', 'redis')");
});

test('E4 verifier 自身契约齐全：本脚本覆盖 D1–D6/F1–F3 全部诊断 id', () => {
  const self = fs.readFileSync(path.join(__dirname, 'run.mjs'), 'utf8');
  for (const id of ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'F1', 'F2', 'F3']) {
    assert(self.includes('[' + id + ']') || self.includes('[' + id), 'verifier 未覆盖诊断项 ' + id);
  }
  assert(self.includes('---target') || self.includes("--' + name"), 'verifier 未实现 --target 参数化');
});

test('E5 负例自检：verifier 不依赖 PHP/Composer，纯 Node 原生模块实现', () => {
  const self = fs.readFileSync(path.join(__dirname, 'run.mjs'), 'utf8');
  assert(self.includes("node:fs") && self.includes("node:path"), 'verifier 应只用 node: 内置模块');
  const cpWord = 'child_' + 'process';
  assert(!self.includes(cpWord), 'verifier 不应拉起子进程（离线纯静态）');
  assert(!/require\(['"]php/.test(self), 'verifier 不得依赖 PHP 运行时');
});

test('E6 源码完整性：修复未误删任何业务模块', () => {
  for (const f of ['app/Models/ArchiveTask.php', 'app/Services/DeployDiagnoser.php',
    'routes/api.php', 'routes/console.php', 'database/data/demo-data.json',
    'frontend/src/App.vue', 'frontend/src/main.js', 'frontend/index.html']) {
    assert(has(f), '修复过程误删文件: ' + f);
  }
  const consolePhp = read('routes/console.php');
  assert(consolePhp.includes('archive:backlog'), 'routes/console.php 缺少 archive:backlog 巡检命令');
});

// ---------- 汇总 ----------

console.log(`\n=== 结果（${label}）：${passed} passed, ${failed} failed ===`);
if (failed > 0) {
  console.log('失败项：\n- ' + failures.join('\n- '));
  process.exit(1);
}
process.exit(0);
