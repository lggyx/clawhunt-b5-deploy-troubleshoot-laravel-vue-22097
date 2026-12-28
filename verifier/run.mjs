// 独立离线验收 verifier（Laravel + Vue 部署排障 · ClawHunt 22097）
//
// 设计：离线运行时自检（不依赖 PHP/Composer/服务）
//   - verifier/lib/php-parse.mjs：纯 Node 的 PHP 配置解析器（return [...] 数组、env() 默认值、
//     .env、supervisor ini、nginx 指令、deploy.sh 命令序列）
//   - verifier/lib/diagnose.mjs：诊断引擎——把解析后的结构化配置按 task.md 诊断契约
//     （D1–D6、F1–F3）执行语义规则；另含 deploy.sh 干跑模拟器（8 阶段顺序执行校验）
//   - 本脚本调用诊断引擎与模拟器，而不是 grep 字符串：
//     「诊断引擎 D1…」= 解析后的真实配置值经过规则函数执行的结果
//
// 用法：
//   node verifier/run.mjs                                   # 默认验收 reference-solution
//   node verifier/run.mjs --target workspace --label workspace
//   node verifier/run.mjs --target verifier/negatives/hardcoded --label hardcoded
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDiagnostics, simulateDeploy } from './lib/diagnose.mjs';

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

if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
  console.log('FATAL 被测目录不存在: ' + target);
  process.exit(2);
}

console.log('=== 验收对象: ' + label + ' (' + targetArg + ') ===');

// ---------- A. 工程完整性（业务代码未被误删/破坏） ----------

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
  const data = JSON.parse(read('database/data/demo-data.json'));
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
  for (const kw of ['app_key', 'storage_perm', 'queue_worker', 'config_cache', 'cors_profile', 'session_domain']) {
    assert(svc.includes(kw), 'DeployDiagnoser 缺少检查项 ' + kw);
  }
  for (const id of ["'D1'", "'D2'", "'D3'", "'D4'", "'D5'", "'D6'"]) {
    assert(svc.includes(id), 'DeployDiagnoser 缺少检查 id ' + id);
  }
});

test('A6 DiagController 输出 degraded/healthy 状态聚合', () => {
  assert(has('app/Http/Controllers/DiagController.php'), '缺少 DiagController');
  const c = read('app/Http/Controllers/DiagController.php');
  assert(c.includes('healthy') && c.includes('degraded'), 'DiagController 未聚合 healthy/degraded 状态');
  assert(c.includes('checks'), 'DiagController 未输出 checks 列表');
});

// ---------- B. 诊断引擎执行（结构化解析后跑规则，非 grep） ----------

const diag = runDiagnostics(target);
const byId = Object.fromEntries(diag.checks.map((c) => [c.id, c]));

for (const id of ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'F1', 'F2', 'F3']) {
  test(`B 诊断引擎 [${id}] 规则执行通过`, () => {
    const c = byId[id];
    assert(c, '诊断引擎未产出 ' + id);
    assert(c.ok, id + ' 未满足：' + c.detail);
  });
}

// ---------- C. deploy.sh 干跑模拟器（解析命令序列 → 8 阶段顺序执行） ----------

const sim = simulateDeploy(target);
const fi = sim.firstIndex;

test('C1 deploy.sh 干跑模拟：8 阶段完整且顺序单调', () => {
  assert(sim.ok, '模拟失败：' + sim.failed.join('；') + ' firstIndex=' + JSON.stringify(fi));
});

test('C2 deploy.sh 干跑模拟：cacheClear 阶段在 cacheBuild 之前（先 clear 后重建）', () => {
  assert(fi.cacheClear >= 0 && fi.cacheBuild >= 0 && fi.cacheClear < fi.cacheBuild, JSON.stringify({ cacheClear: fi.cacheClear, cacheBuild: fi.cacheBuild }));
});

test('C3 deploy.sh 干跑模拟：含 APP_KEY 校验/生成阶段（key:generate）', () => {
  assert(fi.appKey >= 0, '缺少 appKey 阶段（key:generate 或 APP_KEY 校验）');
});

test('C4 deploy.sh 干跑模拟：含 supervisorctl 阶段（reread/update/restart）', () => {
  assert(fi.supervisor >= 0, '缺少 supervisor 阶段');
});

test('C5 deploy.sh 干跑模拟：post-deploy-verify 为最后阶段', () => {
  assert(fi.verify >= 0 && fi.verify === Math.max(...Object.values(fi)), 'verify 不是最后阶段: ' + JSON.stringify(fi));
});

// ---------- D. 反规避与诊断文档 ----------

test('D1 修复态无 TODO(22097) 残留（未修复标记必须清除）', () => {
  const leftovers = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) { if (!['node_modules', '.git'].includes(ent.name)) walk(p); continue; }
      if (!/\.(php|conf|sh|js|vue|env|example)$/.test(ent.name) && ent.name !== '.env.example' && ent.name !== '.env.production') continue;
      if (/\.(json|md|txt)$/.test(ent.name)) continue;
      const s = fs.readFileSync(p, 'utf8');
      if (s.includes('TODO(22097)')) leftovers.push(path.relative(target, p));
    }
  }
  walk(target);
  assert(leftovers.length === 0, '仍有未修复标记: ' + leftovers.join(', '));
});

test('D2 deploy.sh 幂等安全：set -euo pipefail + APP_DIR 锚定', () => {
  const s = read('deploy.sh');
  assert(/set\s+-euo\s+pipefail/.test(s), '缺少 set -euo pipefail');
  assert(/APP_DIR=/.test(s), '缺少 APP_DIR 锚定');
});

test('D3 部署后回归脚本覆盖 health/diag/提交/422/CORS 五项', () => {
  assert(has('scripts/post-deploy-verify.sh'), '缺少 scripts/post-deploy-verify.sh');
  const s = read('scripts/post-deploy-verify.sh');
  for (const kw of ['/api/health', '/api/diag', '/api/tasks', '422']) {
    assert(s.includes(kw), '回归脚本未覆盖 ' + kw);
  }
  assert(/access-control-allow-origin/i.test(s), '回归脚本未覆盖 CORS 预检（access-control-allow-origin）');
});

test('D4 诊断/巡检三段取证文档存在且含复现→修复→回归', () => {
  assert(has('docs/diagnosis.md'), '缺少 docs/diagnosis.md');
  const s = read('docs/diagnosis.md');
  for (const kw of ['故障复现', '修复', '回归']) {
    assert(s.includes(kw), 'docs/diagnosis.md 缺少章节/关键词: ' + kw);
  }
  assert(s.includes('D1') && s.includes('D6'), 'docs/diagnosis.md 未覆盖 D1–D6');
});

// ---------- E. 业务回归与自检 ----------

test('E1 业务层完好：TaskController 状态流转/校验/统一错误体未被破坏', () => {
  const c = read('app/Http/Controllers/TaskController.php');
  assert(c.includes('VALIDATION_ERROR'), 'TaskController 缺少 VALIDATION_ERROR');
  assert(c.includes('NOT_FOUND'), 'TaskController 缺少 NOT_FOUND');
  assert(c.includes('INVALID_TRANSITION'), 'TaskController 缺少 INVALID_TRANSITION');
  assert(c.includes('pending') && c.includes('done') && c.includes('failed'), 'TaskController 状态枚举不全');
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

test('E4 verifier 自身契约齐全：使用诊断引擎执行 D1–D6/F1–F3 全部诊断 id', () => {
  const self = fs.readFileSync(path.join(__dirname, 'run.mjs'), 'utf8');
  for (const id of ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'F1', 'F2', 'F3']) {
    assert(self.includes("'" + id + "'"), 'verifier 未覆盖诊断项 ' + id);
  }
  assert(self.includes('runDiagnostics') && self.includes('simulateDeploy'), 'verifier 未调用诊断引擎/模拟器');
  assert(self.includes("--' + name"), 'verifier 未实现 --target 参数化');
});

test('E5 负例自检：verifier 纯 Node 原生模块实现，不依赖 PHP/Composer 子进程', () => {
  const self = fs.readFileSync(path.join(__dirname, 'run.mjs'), 'utf8');
  assert(self.includes('node:fs') && self.includes('node:path'), 'verifier 应只用 node: 内置模块');
  const cpWord = 'child_' + 'process';
  assert(!self.includes(cpWord), 'verifier 不应拉起子进程（离线确定性）');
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
