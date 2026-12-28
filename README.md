# ClawHunt 22097 — 「Laravel + Vue 部署排障」出题单交付包

本交付是一套完整的「Laravel + Vue 应用部署排障」评测题：任务说明、带故障的初始 workspace、修复后的参考解、独立离线 verifier 与运行取证。产品「云岚照片云」为虚构演示产品。

## 目录结构

```
22097/
├── task.md                     # 任务说明（背景/初始 workspace/诊断契约 D1–D6 与 F1–F3/修复要求/验收标准/离线自检说明）
├── workspace/                  # 初始 workspace：带故障的旧部署骨架（故障点以 TODO(22097) 标注）
│   ├── app/ routes/ config/ bootstrap/ database/   # Laravel 11 业务与自检代码（业务完好，故障在部署配置面）
│   ├── deploy/nginx-site.conf、deploy/supervisor/horizon.conf、deploy.sh   # 含故障的部署配置与脚本
│   ├── frontend/               # Vue 3 + Vite（.env.production 写死 localhost 等 3 处前端故障）
│   └── README.md               # 现场现象清单（8 个故障点）
├── reference-solution/         # 参考解：8 项修复全部落地
│   ├── README.md               # 故障 → 修复对照表 + 真实运行方式（PHP 8.3 + Composer 环境）
│   ├── docs/diagnosis.md       # 故障复现 → 修复 → 回归 三段诊断记录
│   ├── deploy.sh               # 修复后 8 阶段部署脚本
│   └── scripts/check-config-cache.sh、scripts/post-deploy-verify.sh    # 巡检与部署后回归脚本
├── verifier/
│   ├── run.mjs                 # 独立离线验收脚本（Node 原生零依赖，30 条断言，--target/--label 参数）
│   ├── lib/php-parse.mjs       # 纯 Node 的 PHP 配置解析器（return 数组 / env() 默认值 / .env / supervisor ini / nginx / deploy.sh 命令序列）
│   ├── lib/diagnose.mjs        # 诊断引擎：结构化配置执行 D1–D6/F1–F3 规则 + deploy.sh 干跑模拟器（8 阶段顺序）
│   ├── run-offline-demo.mjs    # 可直接运行的离线示例：打印诊断结果与干跑轨迹（reference healthy / workspace 检出故障）
│   ├── fixtures/               # 现场证据（队列积压 42 条、配置缓存过期 mtime 记录）
│   └── negatives/
│       ├── incomplete/         # 负例 1：未修复的 workspace 副本（= 初始骨架）
│       └── hardcoded/          # 负例 2：只写文档/注释、不改真实配置的规避版
├── verifier-output.txt         # 参考解实跑取证（30/30 PASS，exit 0）
├── README.md / LICENSE         # 本文件与 MIT 授权
└── solution-body.json          # 平台提交体
```

## 快速验证（离线自检：无需 PHP/Composer，Node 18+ 即可）

```bash
node verifier/run.mjs                                                  # 参考解：30/30 PASS，exit 0
node verifier/run.mjs --target workspace --label workspace             # 初始骨架：15/30（15 失败），exit 1
node verifier/run.mjs --target verifier/negatives/incomplete --label incomplete   # 未修复负例：15/30（15 失败），exit 1
node verifier/run.mjs --target verifier/negatives/hardcoded --label hardcoded     # 规避负例：16/30（14 失败），exit 1
node verifier/run-offline-demo.mjs                                     # 离线示例：诊断 healthy=true（9/9）+ 干跑 8 阶段 PASS，exit 0
node verifier/run-offline-demo.mjs workspace                           # 离线示例：检出 D1–D6/F1 故障 + 干跑缺阶段，exit 1
```

三条命令的实跑数字已核对一致（见 verifier-output.txt 与 solution-body.json 的「真实运行取证」节）。

## 在有 PHP 8.3 + Composer 环境的真实运行（可选）

```bash
cd reference-solution
composer install
cp .env.example .env          # APP_KEY 已内置纯演示密钥（非真实凭证）
php artisan migrate --seed    # 载入 database/data/demo-data.json 虚构数据
php artisan config:cache && php artisan route:cache
php artisan serve             # 或按 deploy/nginx-site.conf 配 nginx + php-fpm8.3
bash scripts/post-deploy-verify.sh   # BASE_URL 指向部署地址，做 5 项回归
```

workspace 目录未修复，按 task.md 的诊断契约排障后再执行同样步骤。

## 验收对照表（对应 task.md 五条标准）

| # | 验收标准 | 证据 | 结果 |
|---|---|---|---|
| 1 | 任务说明、初始 workspace、参考解、verifier 齐全 | 目录结构四件套 + README 列明用途 | PASS |
| 2 | 环境能独立启动并稳定复现 | 离线自检纯 Node 可复现（verifier-output.txt exit 0）；同时提供完整 Laravel/Vue 源码与部署说明供有 PHP 8.3 + Composer 环境真实运行（reference-solution/README.md） | PASS |
| 3 | verifier 独立设计，覆盖功能与回归、正确性 | 30 条断言：工程完整性 6、诊断引擎执行 D1–D6/F1–F3 共 9、deploy.sh 干跑模拟 5、反规避与诊断文档 4、业务回归与自检 6；诊断引擎把配置结构化解析后跑规则（含 APP_KEY base64 解码 32 字节、CORS 数组、日志默认值求值、deploy.sh 8 阶段干跑顺序） | PASS |
| 4 | 不完整实现与规避测试不通过；不同正确实现均通过 | workspace 15/30（15 失败）、incomplete 15/30（15 失败）、hardcoded 16/30（14 失败）均 exit 1；verifier 只断言 task.md 契约（配置语义值与脚本步骤），不绑定参考解文件措辞 | PASS |
| 5 | 附来源与授权说明 | LICENSE（MIT, Copyright (c) 2026 lggyx）+ 本节声明 | PASS |

## 离线自检的设计说明

本机评测环境无 PHP/Composer，verifier 采用**离线运行时自检**：`verifier/lib/php-parse.mjs` 用纯 Node 解析 PHP 配置（`return [...]` 数组字面量、`env()` 默认值、字符串/嵌套数组）、`.env`、supervisor ini、nginx 指令与 deploy.sh 命令序列；`verifier/lib/diagnose.mjs` 诊断引擎把解析后的结构化值按 task.md 的 D1–D6/F1–F3 规则真正执行（APP_KEY base64 解码 32 字节、CORS allowed_origins 数组、logging 默认级别/天数求值、nginx 指令、trustProxies 调用等），并内置 deploy.sh 干跑模拟器把命令序列映射为 8 个阶段并校验顺序。关键设计：

- **确定性**：纯 Node 原生模块（node:fs/node:path），零 npm 依赖，不拉子进程，任何机器同结果。
- **契约对齐**：诊断规则全部来自 task.md 的诊断契约 id（D1–D6、F1–F3），对「按契约完成的任意正确修复」都通过，不绑定参考解措辞。
- **反规避**：`X-Forwarded-Proto`/`trustProxies` 停留在注释状态（解析前剥离注释）、`.env` 值与注释矛盾、只补文档不补脚本步骤，均会被诊断引擎拒绝（hardcoded 负例 14 条失败即为实证）。
- **离线示例**：`node verifier/run-offline-demo.mjs` 可单独运行：对 reference 输出 healthy=true（9/9）与 8 阶段干跑轨迹（exit 0）；对 workspace 输出 D1–D6/F1 故障与缺失阶段（exit 1）。
- **负例对照**：`incomplete`（= workspace 精确副本，断言结果逐条一致）与 `hardcoded`（文档规避版）用于自证 verifier 区分度。

## 来源与合规声明

全部源码、配置、脚本、文档与种子数据由本人从零编写。相册/照片/任务均为虚构演示数据，不含任何真实生产数据、个人隐私或第三方闭源素材；`.env.example` 中密钥位为随机生成的演示密钥（格式合法但仅用于本评测），数据库口令留空，不包含任何有效凭证。以 MIT 许可证授权模型训练、评测与改写加工。
