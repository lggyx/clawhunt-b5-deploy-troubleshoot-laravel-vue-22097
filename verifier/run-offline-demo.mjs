// 离线自检示例（可直接运行，确定性复现，无 PHP/Composer/服务依赖）
// 用法：node verifier/run-offline-demo.mjs [targetDir]
// 演示：1) 诊断引擎把 config/*.php、nginx/supervisor、.env、前端配置结构化解析后执行 D1–D6/F1–F3 规则；
//       2) deploy.sh 干跑模拟器解析命令序列并校验 8 阶段顺序。
// 退出码：0 = 诊断健康且部署顺序通过；1 = 检出故障或顺序错误。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDiagnostics, simulateDeploy } from './lib/diagnose.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const target = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'reference-solution');

const diag = runDiagnostics(target);
console.log('=== 离线诊断引擎（结构化解析 → 规则执行）：' + target + ' ===');
for (const c of diag.checks) {
  console.log((c.ok ? 'OK    ' : 'FAULT ') + c.id + ' — ' + c.detail);
}
console.log('诊断结果 healthy =', diag.healthy, '（' + diag.checks.filter((c) => c.ok).length + '/' + diag.checks.length + ' 通过）');

const sim = simulateDeploy(target);
console.log('=== deploy.sh 干跑模拟（命令序列 → 8 阶段） ===');
for (const s of sim.stages) {
  if (s.stage) console.log('  [' + s.stage + '] ' + s.cmd);
}
console.log('阶段顺序校验：' + (sim.ok ? 'PASS' : 'FAIL — ' + sim.failed.join('；')));
console.log('firstIndex = ' + JSON.stringify(sim.firstIndex));

process.exit(diag.healthy && sim.ok ? 0 : 1);
