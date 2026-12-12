# 历史协作配置

本阶段由 Winston 一人负责产品、前端、监测、数据与交付。以下仅保留原分工与工具记录，不再作为其他成员的交付要求。当前开发以根目录 AGENTS.md 为准。

## 配置与实际能力

本配置从共同开发基线 `8294afe19788402b0a6cd8f327ecdd4e9c6766a3` 创建，不包含尚未合并的发布保护 PR 或其他功能分支。每次重新核对实际远程基线，不把这里的 SHA 当永久状态。

- 原 AGENTS.md 三行维护规则原样保留，追加三部门、委派契约、并行安全、审查和发布边界。
- `.codex/config.toml` 使用官方 `[agents]` 的 `enabled=true` 与 `max_concurrent_threads_per_session=2`，后者统计主会话之外的开放子线程。
- `.codex/agents/*.toml` 为官方独立文件格式：3 个主智能体角色、6 个专业叶子角色。继承当前账号模型与推理设置，不强制新模型/收费方案，不改变全局配置或权限。
- 主智能体应运行在人类自己的根会话，不能由另一个主智能体嵌套派生。三个部门分开会话，不共享隐藏上下文。
- 子智能体禁止递归委派；当前官方配置未找到可用的独立深度上限，本项目不杜撰 max_depth。禁递归属于指令约束，不是操作系统隔离。
- 专业审查角色默认只读，但自定义指令不会建立独立只读沙箱；真正只读测试需父会话选择只读权限。
- 本 ChatGPT 会话的 spawn 工具不提供自定义角色名参数。因此验收时显式让子任务读取相应 TOML；不冒称工具自动装载角色。
- 新项目配置不会热更新本会话的工具上限。新开项目会话后检查生效配置；若宿主/管理员策略不支持，就按最多两个的工作约束执行并如实记录。没有调度工具则顺序执行。
- 通过本次原生启动配置检查，只能说明命令接受配置；不能替代自定义角色加载、硬限制或各同事账号的实际验收。

官方依据（2026-11-27 查阅）：
[Subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents)；
[Configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference)。
自定义角色位于项目 `.codex/agents/`，不是旧版内嵌角色注册表；项目不写已弃用/未验证的 profiles 设置。

## 三人如何开始

首先克隆仓库并切到经过审查的团队基线，各自建立个人功能分支。打开**包含 AGENTS.md 的 repository 根目录**。如果 Codex 提示项目可信度，先自行检查本 PR 的配置，再由本人确认；脚本不自动修改全局 trust。

在 Codex / ChatGPT 项目新会话中使用：

- Winston：`我是 Winston，请担任 core_technology_lead。先读 AGENTS.md 和 .codex/agents/core_technology_lead.toml；本次任务是……`
- Wang：`我是 Wang，请担任 frontend_ux_lead。先读 AGENTS.md 和 .codex/agents/frontend_ux_lead.toml；本次任务是……`
- Ke：`我是 Ke，请担任 data_engineering_lead。先读 AGENTS.md 和 .codex/agents/data_engineering_lead.toml；本次任务是……`

这明确选择根会话的角色，不假装“选择一个子智能体”会自动把它升级为主智能体。

也可使用本机已有的 Python 3.11+ 与 Codex CLI：
```sh
python3 scripts/start-team-agent.py winston
python3 scripts/start-team-agent.py wang
python3 scripts/start-team-agent.py ke
```
脚本读取本项目角色，并通过原生 `-c developer_instructions=...` 给**当前新启动的主会话**传入指令；不复制 auth，不改 ~/.codex，不装依赖。CLI 需在 PATH，仍使用各自官方登录。
只读示例：`python3 scripts/start-team-agent.py winston --read-only --task "只读检查 V0 消费边界，启动本部门两个子任务"`。
`--dry-run` 只检查配置，不启动模型、不证明实际调度。

## 日常任务与审查

主智能体先检查身份、任务授权、当前 SHA、工作树和相关代码。复杂且独立的工作最多并行两个：
- Winston：core_engineering + review_qa。
- Wang：frontend_development + ux_browser_qa。
- Ke：monitoring_engineering + data_validation。

任务卡模板：
```text
任务编号：
目标：
基线：branch + 完整 commit SHA
负责范围 / 允许修改文件：
禁止修改文件：
依赖：
交付物 / 验收标准：
外部权限 / 成本限制：
必须作为叶子，禁止再委派。
```
叶子回报后由主智能体核实。开发完再让审查者检查最终 diff；APPROVE 是建议，不是自动 merge 权限。三人通过 PR/Issue/Commit 交接；共享契约、构建、ID 与事实来源先协调。默认不访问供应商、生产、Secrets 或付费服务。

## 验证与回退

离线配置测试：
```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p test_team_agents.py -v
```
真实并行证据见 [验收记录](team-agent-smoke-evidence.md)，不要把 TOML 解析或 dry-run 当作运行结果。
配置只涉及组织、文档、启动器和测试，不改变 Website/Monitor/History/V0 行为。需回退时，review 后 revert 本配置提交，不重置他人工作、不删除现有分支或 PR。
GitHub CLI 认证失效不会阻止本地配置，但会影响 push；不得打印令牌，使用官方登录或已授权连接器。
