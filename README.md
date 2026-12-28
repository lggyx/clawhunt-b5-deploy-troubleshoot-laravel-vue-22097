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
│   ├── run.mjs                 # 独立离线验收脚本（Node 原生零依赖，32 条断言，--target/--label 参数）
│   ├── fixtures/               # 现场证据（队列积压 42 条、配置缓存过期 mtime 记录）
│   └── negatives/
│       ├── incomplete/         # 负例 1：未修复的 workspace 副本（= 初始骨架）
│       └── hardcoded/          # 负例 2：只写文档/注释、不改真实配置的规避版
├── verifier-output.txt         # 参考解实跑取证（32/32 PASS，exit 0）
├── README.md / LICENSE         # 本文件与 MIT 授权
└── solution-body.json          # 平台提交体
```

## 快速验证（离线自检：无需 PHP/Composer，Node 18+ 即可）

```bash
node verifier/run.mjs                                                  # 参考解：32/32 PASS，exit 0
node verifier/run.mjs --target workspace --label workspace             # 初始骨架：18/32（14 失败），exit 1
node verifier/run.mjs --target verifier/negatives/incomplete --label incomplete   # 未修复负例：18/32（14 失败），exit 1
node verifier/run.mjs --target verifier/negatives/hardcoded --label hardcoded     # 规避负例：18/32（14 失败），exit 1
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
| 3 | verifier 独立设计，覆盖功能与回归、正确性 | 32 条断言：种子自洽 6、D1–D6 修复态 12、F1–F3 前端契约 4、部署脚本步骤/回归 4、业务回归与反规避 6；含 APP_KEY base64 解码校验、deploy.sh 阶段顺序断言、注释敷衍检测 | PASS |
| 4 | 不完整实现与规避测试不通过；不同正确实现均通过 | workspace 18/32（14 失败）、incomplete 18/32（14 失败）、hardcoded 18/32（14 失败）均 exit 1；verifier 只断言 task.md 契约（配置内容与脚本步骤），不绑定参考解文件措辞 | PASS |
| 5 | 附来源与授权说明 | LICENSE（MIT, Copyright (c) 2026 lggyx）+ 本节声明 | PASS |

## 离线自检的设计说明

本机评测环境无 PHP/Composer，verifier 采用离线契约自检：直接读取被测目录的种子数据、`.env.example`、config、nginx/Supervisor 配置、deploy/回归脚本与前端配置做静态断言。关键设计：

- **确定性**：纯 Node 原生模块（node:fs/node:path），零 npm 依赖，不拉子进程，任何机器同结果。
- **契约对齐**：断言全部来自 task.md 的诊断契约 id（D1–D6、F1–F3），verifier 对「按契约完成的任意正确修复」都通过，不绑定参考解措辞。
- **反规避**：`X-Forwarded-Proto`/`trustProxies` 停留在注释状态、`.env` 值与注释矛盾、只补文档不补脚本步骤，均会被对应断言拒绝（hardcoded 负例 14 条失败即为实证）。
- **负例对照**：`incomplete`（= workspace 精确副本，断言结果逐条一致）与 `hardcoded`（文档规避版）用于自证 verifier 区分度。

## 来源与合规声明

全部源码、配置、脚本、文档与种子数据由本人从零编写。相册/照片/任务均为虚构演示数据，不含任何真实生产数据、个人隐私或第三方闭源素材；`.env.example` 中密钥位为随机生成的演示密钥（格式合法但仅用于本评测），数据库口令留空，不包含任何有效凭证。以 MIT 许可证授权模型训练、评测与改写加工。
