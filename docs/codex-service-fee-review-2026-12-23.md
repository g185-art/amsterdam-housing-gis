# Codex 独立复验：每月额外费用自动更新修复

基线：`7e2973f`；只修改 `feature/ke-room-catalog-review`。空房监测、申请、订阅、V0 库存契约、生产 Worker 和主分支不改。

## 官方公开结构与范围（2026-12-23 人工查阅）

- [OurDomain South East 费用表](https://www.thisisourdomain.nl/amsterdam-south-east/service-charges) 6 种非带家具的房型使用 charges，4 种带家具的房型使用 costs。两者都是网页明确列出的每月总服务费用；按家具配置和房型标题匹配，不把基础租金、全部月租、押金或可选费用当作服务费。页面的零宽空格、金额分行及不同破折号也应处理。
- [Xior Brinktoren](https://www.xiorstudenthousing.eu/netherlands/amsterdam/brinktoren-student-accommodation/) 公布楼盘统一月度预付费 €283；原来 5 个房型的明确费用来源均是该页面。固定统一费用且分项不冲突时才允许确认这些房型的费用。
- [Xior Karspeldreef](https://www.xiorstudenthousing.eu/netherlands/amsterdam/karspeldreef-student-accommodation/) 使用 advanced 字样，官网总额 €310–330 与分项合计 €210–230 不一致。保留官网列出的楼盘总额和冲突提示，不用于房型月总费用。
- [Xior Naritaweg](https://www.xiorstudenthousing.eu/netherlands/amsterdam/naritaweg-student-accommodation/) 公布楼盘范围 €235.50–257，尚未明确对应每个房型的具体费额。范围按楼盘级展示，不凭空给每个房型赋同一个费用。
- 仅使用公开介绍区内明确标注的总额，不读取预订步骤或库存区。测试素材是依据上述真实结构制作的最小摘录和模拟变动，不是在线持续采集。

## 数据一致性与诊断

费用上下界须来自同一份来源、同一核查时刻并通过两次一致核查，防止把不同轮次费用上下界拼接。公开 catalog facts 可包含明确的楼盘级费用项（scope=building、room_id=null）；只允许既有 Xior 楼盘的官方住房来源。楼盘范围不冒充独立房型报价。房型字段一旦成功更新，使用同一份资料重新计算已核实房型的楼盘费用范围，标明覆盖与日期。若楼盘从统一固定价变为未区分房型的区间，先前固定的房型报价不再代表当前费用；保留数据来源但暂停总价推算直到具体费用可核实。

## 正式采集验收（待许可）

1. 逐来源确认自动访问与公开结构化资料再发布许可，并按精确 HTTPS URL 保存证据；分别审批两件事。没有许可不得开启对应来源。
2. 只在非生产环境启用已批准 URL，分别确认 6 小时最短间隔、只读公开资料、专用 KV；没有审批则保持发布关闭。
3. 48–72 小时实际试运行（每 6 小时一次，至少 8–12 个周期），保留每次的私有来源/字段诊断、价格及费用上下界、连续遗漏次数、拒绝访问/暂停、历史核查日期与页面展示证据。
4. 以每来源及字段为单位验收成功率，人工抽查至少上述三个 Xior 官网页及两种 OurDomain 标签，验证失败恢复、两次一致、无越权访问、无虚假房型报价、无过期数据假装新鲜。出现来源拒绝后停止，不能绕过。
5. 实际试运行通过并经维护者决定后才允许单独部署。现阶段只进行本地回放及回归测试，不启用定时官网抓取，不使用生产密钥，不发送通知。

模拟 72 小时不是 72 小时真实运行；以实际授权后的证据为准。
