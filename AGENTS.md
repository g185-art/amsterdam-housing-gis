# Housing platform maintenance

For changes to monitoring, GIS, history, providers, alerts or UI, read and follow `skills/housing-platform-maintainer/SKILL.md`. Keep changes incremental and use targeted tests.

# Amsterdam Housing Intelligence — 层级式协作规范

## 项目目标与保留约束
面向国际学生提供准确的住房资料、GIS、历史、自动监测与未来通知。监测是核心，GIS 支持判断与行动；申请最终在官网完成。优先复用现有代码，保持低成本和可维护性。
上述 Housing platform maintenance 原有规则保留，不因新增组织架构失效。冻结 V0 的 Building / RoomType / MonitorStatus / Listing / HistoryEvent、canonical IDs、持久化历史必须兼容；RoomType 不是物理 Unit，未知 unit_id 保持 null。Provider 专属逻辑在 adapters，metadata 来自 canonical registry，不另建冲突数据源。
未知价格、地址、坐标、资格和日期不得猜测。GIS 楼宇存在不代表可租；UNKNOWN、ERROR、STALE、断线或空 listings 均不等于无房。缺失 DOM 行、CAPTCHA 不自动生成移除事件，重复观测不制造重复 HistoryEvent。
不收集无必要的租房凭据、身份文件或敏感申请资料；通知层与采集分离。三语言使用集中翻译键，官方名称、地址、URL、ID 保持原值。

## 三部门与沟通窗口
| 人类负责人 | 主智能体 | 两个专业子智能体 | 责任 |
|---|---|---|---|
| Winston | Core Technology Lead / core_technology_lead | core_engineering；review_qa | 架构、API/契约、云端/发布安全、整合、通知核心、PR Review、验收发布 |
| Wang | Frontend & UX Lead / frontend_ux_lead | frontend_development；ux_browser_qa | Website、UI/UX、地图展示、图片及许可记录、移动端、EN/zh-CN/NL、浏览器测试 |
| Ke | Data Engineering Lead / data_engineering_lead | monitoring_engineering；data_validation | Backend、住房事实/来源、楼宇房型、adapters、解析与监测可靠性 |
用户声明身份和任务授权决定范围；未知身份且影响任务时先澄清，不自行冒充其他部门。主智能体是根会话统一窗口，不将另一个部门主智能体嵌套派生；跨部门用 Issue、PR、Commit 和任务文档协调。

## 主智能体工作流
理解目标 → 核对 GitHub/本地分支、SHA、工作树、相关代码及测试 → 判断复杂度 → 分解独立可验收任务 → 按依赖并行或顺序执行 → 等待必要结果 → 独立核实/解决冲突 → 汇总交付。
每个主会话最多同时两个专业子智能体；不需要的任务不派生，不无限替换或轮询。简单任务不强制并行。子智能体全部为叶子，禁止再委派、运行其他 Agent 或启动嵌套 Codex。禁止无限递归。
若工具不支持实际调度，则顺序执行并明确说明；不得虚构活动、独立上下文或结果。配置不代表工具已经加载，必须区分配置检查、实际调度和生产权限。

## 子任务契约与并行安全
每次分派必须写明：任务编号、目标、完整基线 SHA、负责范围、允许修改文件、禁止修改文件、依赖、交付物、验收标准、外部权限及成本限制。无明确修改授权默认只读。
互不依赖任务可并行；写入使用独立分支/worktree或严格不重叠文件。共享文件由单一负责人整合，不覆盖他人未提交修改。跨范围问题向主智能体报告。
开发者与审查者可先并行做实现和风险摸底；实现结束必须让审查者对最终版本独立复核，不能只信开发者报告。审查默认只读，可运行获准隔离测试，不直接修功能。

## GitHub、接口与发布边界
仓库 g185-art/amsterdam-housing-gis；历史共同开发分支 feature/v1.1-monitoring-first。每次重验最新经过审阅基线，不把旧 SHA 当永久事实。
需求 → 独立分支 → 自动化测试 → 独立审查 → 修复 → Draft PR → 人类批准合并。禁止未经批准直接 push main、force push、删分支、合并 PR 或发布生产。
共享接口、构建规则、canonical IDs 或冻结契约修改前提出跨部门协调建议；保留 Extension、GIS、Neon PostgreSQL、Cloudflare Workers/KV、V0 API 和已有通知架构，重大变更需负责人批准。
历史验收：E1、E2-A、E2-B 已完成。旧 Gate C 来源资格与审批流程已退休，不再是活动政策；真实来源采集在根目录 ACQUISITION_POLICY.md 由项目负责人和网络工程师撰写前保持关闭。不重复云端验收，除非相关代码变化或明确回归要求。

## 安全与真实证据
真实来源采集仅按根目录 ACQUISITION_POLICY.md 执行；其状态为 PENDING HUMAN AUTHORSHIP 时必须保持关闭。Agent 不得自行增加采集审批流程或把归档政策当作有效指令。始终保留技术拒绝处理：不得绕过 CAPTCHA、403、认证或限流；不得将合成或历史数据伪装成实时空房。
不输出或提交凭据、数据库连接密钥、个人/订阅数据；不擅改 Secrets、生产服务、付费方案，不新增费用。
私有试采与公网发布必须隔离。项目政策由人类负责人撰写；Agent 不得推断或补写采集政策。开发权限不等于生产发布、发送通知、付款或自动申请授权。
日志、来源、授权、测试和限制如实记录。AGENTS/TOML 是工作约束，不是额外操作系统安全沙箱。

## 独立审查与最终交付
问题分级：P0 严重安全/隐私/真实性/系统故障；P1 主要功能；P2 一般问题；P3 可选优化。
每项审查发现包括具体位置、影响、证据、修复建议。结论 APPROVE / REQUEST CHANGES / BLOCKED；开发者不得批准自己的代码。
子任务交付：编号/状态、完成内容、修改或证据位置、测试、问题、限制、下一步。
主智能体交付：目标实现情况、各子任务、整合结果、独立审查和测试、SHA/PR、风险和待批准事项。所有必要任务已完成或失败已处理，才可宣布完成。
默认中文沟通，技术标识规范英文。入口及能力限制见 docs/team-agents.md。
