# 真实只读并行调度验收 · 2026-11-27

## 环境与基线
- 仓库：g185-art/amsterdam-housing-gis。
- 通过已授权 GitHub connector 的 fetch_commit 核对共同开发分支 HEAD：8294afe19788402b0a6cd8f327ecdd4e9c6766a3；原 AGENTS.md 与本地基线一致。
- 当前新分支：feature/hierarchical-agent-collaboration。
- 空的新工作目录下创建独立 repository 副本，未覆盖原先开发工作树或未提交工作。
- Codex CLI：0.171.0-alpha.13.2；原仓库无项目 .codex/agents 或配置；用户全局配置没有 agents/profiles，本次未改动全局配置。
- 当前原生 collaboration.spawn_agent 可调用，实际任务各有独立上下文；没有模拟进程、定时服务或生产操作。

## 两个原生子任务（同一主智能体，最多两个）
| 任务 | 原生 task_name | UTC 开始 | UTC 完成 | 独立结果 |
|---|---|---|---|---|
| AGENT-SMOKE-01 | /root/core_engineering_smoke | 13:53:52 | 13:54:08 | 静态追踪 Monitor→数据库→V0→KV/API；返回三个位置证据 |
| AGENT-SMOKE-02 | /root/review_qa_smoke | 13:54:05 | 13:54:55 | 独立解析10个TOML；核对3主+6叶、原维护规则与安全约束；静态 APPROVE |

执行区间实际重叠 13:54:05–13:54:08 UTC。由 spawn_agent 返回上述两个独立任务标识，后续均收到 FINAL_ANSWER；未启动第三个任务或嵌套子智能体。
每份任务显式包含目标、完整 SHA、允许修改（无）、禁止范围、依赖/交付、验收与无外部访问/费用限制。
当前 spawn 工具没有自定义角色名参数，两个任务分别读取 core_engineering.toml 与 review_qa.toml；**证明的是原生独立并行与角色指令执行，不是命名角色自动加载**。

## 主智能体核查
- SMOKE-01 引用 cloud/scheduled.js:22–36、cloud/store.js:17–46、cloud/v0.js:32–58、cloud/snapshot-publisher.js:3–17、edge/worker.mjs:7–17；主智能体逐项核对现有代码。默认 QUALIFIED_CLOUD_TARGETS 为空，失败/过期不成为可租，KV 缺失返回503。
- SMOKE-02 核对基线和分支、原 AGENTS 三行原样保留、10个TOML有效、9角色唯一。明确未证明运行时自动加载或并发硬限制。
- 两个子任务都没有写文件、改 refs、访问网络、供应商或生产数据库，没有启用云端任务，没有再委派。
- 原生 CLI debug prompt-input 在受限模式失败（Operation not permitted）；获准的原生命令随后 exit 0，确认项目 AGENTS 被读入。诊断输出未提交（可能包含本机上下文）。
- 原生 CLI app-server --print-startup-config exit 0；只确认启动配置检查通过，不声称它枚举了自定义角色或证明并发硬限制。
- 没有为验证创建付费资源、模型服务或云任务。

## 离线回归与最终复核
离线 Python 测试5项通过：并发配置且不覆盖权限、9个官方格式角色文件、6叶禁递归、3个主会话启动 argv、原维护规则保留。
三个启动入口 dry-run 成功，明确 model_session_started=false；不把 dry-run 计为真实调度。
最终独立审查结果在提交前补充。无需运行住房采集或重新做 E1/E2-A/E2-B。

## 最终独立审查
AGENT-SMOKE-02-FINAL 在 13:58:12–13:58:38 UTC 复核最终启动器、测试和两份文档：APPROVE，仅为审查建议。
独立运行5/5单元测试，额外检查三个负责人的特殊字符任务文本保持单个 argv，未执行 shell。
核对 AGENTS.md / config.toml 与初审哈希一致，最终不冒称自定义角色自动加载或并发硬限额已验证。
没有发现P0–P3具体问题；未修改文件或 refs、未联网、未派生子智能体。主智能体在此追加审查记录。
