// 离线诊断引擎（纯 Node，零依赖）：把被测目录的 PHP 配置、nginx/supervisor、.env、前端配置
// 结构化解析后，按 task.md 诊断契约（D1–D6、F1–F3）执行语义规则；并提供 deploy.sh 干跑模拟器。
// 与「grep 字符串」不同：本引擎解析配置值为结构化数据后运行规则，可被 verifier 与示例脚本直接执行。

import fs from 'node:fs';
import path from 'node:path';
import {
  parsePhpConfig,
  parseDotenv,
  parseIni,
  parseNginxLines,
  parseShellCommands,
  stripPhpComments,
} from './php-parse.mjs';

function readIf(dir, rel) {
  const p = path.join(dir, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
}

export function loadTarget(dir) {
  const corsSrc = readIf(dir, 'config/cors.php');
  const loggingSrc = readIf(dir, 'config/logging.php');
  const appCfgSrc = readIf(dir, 'config/app.php');
  const bootstrapSrc = readIf(dir, 'bootstrap/app.php');
  const envSrc = readIf(dir, '.env.example');
  const nginxSrc = readIf(dir, 'deploy/nginx-site.conf');
  const supervisorSrc = readIf(dir, 'deploy/supervisor/horizon.conf');
  const deployShSrc = readIf(dir, 'deploy.sh');
  const frontendEnvSrc = readIf(dir, 'frontend/.env.production');
  const clientSrc = readIf(dir, 'frontend/src/api/client.js');
  const viteSrc = readIf(dir, 'frontend/vite.config.js');

  return {
    cors: corsSrc ? parsePhpConfig(corsSrc) : null,
    logging: loggingSrc ? parsePhpConfig(loggingSrc) : null,
    appCfg: appCfgSrc ? parsePhpConfig(appCfgSrc) : null,
    appCfgRaw: appCfgSrc,
    bootstrapRaw: bootstrapSrc,
    bootstrapCode: bootstrapSrc ? stripPhpComments(bootstrapSrc) : null,
    env: envSrc ? parseDotenv(envSrc) : null,
    nginxLines: nginxSrc ? parseNginxLines(nginxSrc) : null,
    supervisor: supervisorSrc ? parseIni(supervisorSrc) : null,
    deployCmds: deployShSrc ? parseShellCommands(deployShSrc) : null,
    frontendEnv: frontendEnvSrc ? parseDotenv(frontendEnvSrc) : null,
    clientRaw: clientSrc,
    viteRaw: viteSrc,
    hasCheckCacheScript: fs.existsSync(path.join(dir, 'scripts/check-config-cache.sh')),
    hasVerifyScript: fs.existsSync(path.join(dir, 'scripts/post-deploy-verify.sh')),
  };
}

function arrValues(v) {
  if (v == null) return [];
  if (Array.isArray(v)) return v;
  if (typeof v === 'object') return Object.values(v);
  return [v];
}

// 返回 [{id, ok, detail}]；ok=true 表示修复态满足契约
export function runDiagnostics(dir) {
  const t = loadTarget(dir);
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail });

  // D1 APP_KEY
  {
    const key = t.env ? String(t.env.APP_KEY || '') : '';
    const fmtOk = /^base64:[A-Za-z0-9+/]{43}=$/.test(key);
    let decoded = -1;
    if (fmtOk) decoded = Buffer.from(key.slice(7), 'base64').length;
    const keyRefOk = t.appCfgRaw ? /'key'\s*=>\s*env\(\s*['"]APP_KEY['"]/.test(stripPhpComments(t.appCfgRaw)) : false;
    const keyGenInDeploy = (t.deployCmds || []).some((c) => /artisan\s+key:generate/.test(c));
    const ok = fmtOk && decoded === 32 && keyRefOk && keyGenInDeploy;
    add('D1', ok, `APP_KEY=${fmtOk ? 'base64 格式' : '缺失/非法'}，解码 ${decoded} 字节；config/app.php 读取 env(APP_KEY)=${keyRefOk}；deploy.sh 含 key:generate=${keyGenInDeploy}`);
  }

  // D2 storage 权限
  {
    const cmds = t.deployCmds || [];
    const chown = cmds.some((c) => /^chown\s+-R\s+www-data:www-data\s+.*storage/.test(c) && /bootstrap\/cache/.test(c));
    const chmod = cmds.some((c) => /^chmod\s+-R\s+775\s+.*storage/.test(c) && /bootstrap\/cache/.test(c));
    add('D2', chown && chmod, `chown www-data storage+bootstrap/cache=${chown}；chmod 775 storage+bootstrap/cache=${chmod}`);
  }

  // D3 队列 worker
  {
    let cmd = null;
    if (t.supervisor && t.supervisor.sections) {
      for (const [name, sec] of Object.entries(t.supervisor.sections)) {
        if (/horizon/i.test(name) && sec.command) cmd = sec.command;
      }
    }
    const cmdOk = !!cmd && /\bartisan\s+horizon\b/.test(cmd) && !/horizon:work/.test(cmd);
    const cmds = t.deployCmds || [];
    const supOk = cmds.some((c) => /^supervisorctl\s+reread/.test(c)) && cmds.some((c) => /^supervisorctl\s+update/.test(c)) && cmds.some((c) => /^supervisorctl\s+restart\b/.test(c));
    add('D3', cmdOk && supOk, `supervisor command=${JSON.stringify(cmd)}（合法=${cmdOk}）；deploy.sh supervisorctl reread/update/restart=${supOk}`);
  }

  // D4 配置缓存顺序
  {
    const cmds = t.deployCmds || [];
    const idx = (re) => cmds.findIndex((c) => re.test(c));
    const cfgClear = idx(/artisan\s+config:clear/);
    const rteClear = idx(/artisan\s+route:clear/);
    const cfgCache = idx(/artisan\s+config:cache/);
    const rteCache = idx(/artisan\s+route:cache/);
    const orderOk = cfgClear >= 0 && cfgCache >= 0 && rteClear >= 0 && rteCache >= 0 && cfgClear < cfgCache && rteClear < rteCache;
    add('D4', orderOk, `deploy.sh 顺序 config:clear@${cfgClear} < config:cache@${cfgCache} 且 route:clear@${rteClear} < route:cache@${rteCache}；check-config-cache.sh=${t.hasCheckCacheScript}`);
    if (orderOk && t.hasCheckCacheScript) checks[checks.length - 1].ok = true;
    else checks[checks.length - 1].ok = false;
  }

  // D5 CORS
  {
    const cors = t.cors && t.cors.value;
    const origins = cors ? arrValues(cors.allowed_origins) : [];
    const hasStar = origins.includes('*');
    const hasProd = origins.includes('https://photos.yunlan-demo.cn');
    const hasDev = origins.includes('http://localhost:5173');
    const cred = cors ? cors.supports_credentials === true : false;
    add('D5', origins.length > 0 && !hasStar && hasProd && hasDev && cred,
      `allowed_origins=${JSON.stringify(origins)}；supports_credentials=${cred}`);
  }

  // D6 反代信任 + 日志基线
  {
    const nginxOk = !!t.nginxLines && t.nginxLines.some((l) => /fastcgi_param\s+X-Forwarded-Proto\s+\$scheme\s*;/.test(l));
    const trustOk = !!t.bootstrapCode && /->trustProxies\s*\(/.test(t.bootstrapCode);
    const lg = t.logging && t.logging.value;
    const daily = lg && lg.channels && lg.channels.daily ? lg.channels.daily : null;
    const levelOk = !!daily && daily.level === 'error';
    const daysOk = !!daily && Number(daily.days) >= 14;
    const envLevel = t.env ? t.env.LOG_LEVEL : undefined;
    const envDays = t.env ? Number(t.env.LOG_DAILY_DAYS) : NaN;
    const envOk = envLevel === 'error' && envDays >= 14;
    add('D6', nginxOk && trustOk && levelOk && daysOk && envOk,
      `nginx X-Forwarded-Proto=${nginxOk}；bootstrap trustProxies=${trustOk}；logging daily.level=${daily && daily.level} days=${daily && daily.days}；.env LOG_LEVEL=${envLevel} LOG_DAILY_DAYS=${envDays}`);
  }

  // F1 前端 baseURL
  {
    const base = t.frontendEnv ? t.frontendEnv.VITE_API_BASE_URL : undefined;
    const envOk = base === '/api';
    const usesImportMeta = !!t.clientRaw && /import\.meta\.env\.VITE_API_BASE_URL/.test(t.clientRaw);
    const hardcoded = !!t.clientRaw && /localhost:8000/.test(t.clientRaw);
    add('F1', envOk && usesImportMeta && !hardcoded, `VITE_API_BASE_URL=${JSON.stringify(base)}；client.js 读取 import.meta.env=${usesImportMeta}；硬编码 localhost=${hardcoded}`);
  }

  // F2 前端错误解析
  {
    const c = t.clientRaw || '';
    const hasCode = /error\.code|err\.code|\.code\s*=/.test(c);
    const hasAccept = /Accept['"]?\s*[:=]\s*['"]application\/json/.test(c);
    add('F2', hasCode && hasAccept, `client.js error.code 解析=${hasCode}；Accept: application/json=${hasAccept}`);
  }

  // F3 dev 代理
  {
    const v = t.viteRaw || '';
    const proxyOk = /['"]\/api['"]/.test(v) && /http:\/\/localhost:8000/.test(v) && /proxy/.test(v);
    add('F3', proxyOk, `vite.config.js proxy /api → http://localhost:8000=${proxyOk}`);
  }

  return { checks, healthy: checks.every((c) => c.ok) };
}

// deploy.sh 干跑模拟器：解析顶层命令序列并分类为 8 个阶段，校验顺序与完整性
export function simulateDeploy(dir) {
  const cmds = parseShellCommands(readIf(dir, 'deploy.sh') || '');
  const stages = [];
  for (const c of cmds) {
    let stage = null;
    if (/^composer\s+install/.test(c)) stage = 'deps';
    else if (/artisan\s+key:generate|APP_KEY/.test(c)) stage = 'appKey';
    else if (/^chown\s|^chmod\s/.test(c)) stage = 'perms';
    else if (/artisan\s+migrate|artisan\s+db:seed/.test(c)) stage = 'migrate';
    else if (/npm\s+(ci|install|run\s+build)/.test(c)) stage = 'build';
    else if (/artisan\s+config:clear|artisan\s+route:clear/.test(c)) stage = 'cacheClear';
    else if (/artisan\s+config:cache|artisan\s+route:cache/.test(c)) stage = 'cacheBuild';
    else if (/^supervisorctl\s+restart|^supervisorctl\s+reread|^supervisorctl\s+update/.test(c)) stage = 'supervisor';
    else if (/post-deploy-verify/.test(c)) stage = 'verify';
    stages.push({ stage, cmd: c });
  }
  const first = (name) => stages.findIndex((s) => s.stage === name);
  const order = ['deps', 'appKey', 'perms', 'migrate', 'build', 'cacheClear', 'cacheBuild', 'supervisor', 'verify'];
  const idx = order.map(first);
  const allPresent = idx.every((i) => i >= 0);
  const monotonic = allPresent && idx.every((v, i) => i === 0 || v > idx[i - 1]);
  const failed = [];
  if (!allPresent) failed.push('缺少阶段: ' + order.filter((_, i) => idx[i] < 0).join(','));
  if (allPresent && !monotonic) failed.push('阶段顺序错误: ' + JSON.stringify(Object.fromEntries(order.map((n, i) => [n, idx[i]]))));
  return { ok: allPresent && monotonic, stages, failed, firstIndex: Object.fromEntries(order.map((n, i) => [n, idx[i]])) };
}
