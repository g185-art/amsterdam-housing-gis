# Codex 第二轮复验：费用区域及房型属性更新

基线 e4a8faef299e05d52cfc86c0796733776663cab1；仅测试分支 feature/ke-room-catalog-review。本次不更改 canonical 房型、库存、申请、通知、主分支或生产。

## Xior 费用区

[Karspeldreef 官网公开介绍](https://www.xiorstudenthousing.eu/netherlands/amsterdam/karspeldreef-student-accommodation/)（2026-12-23 人工查阅）：费用表声明 €310–330，分项合计 €210–230。后续设施介绍重复出现两个 Laundry 标题。之前 70 行窗口读取越界，将它们错误当作费用行，导致 fee_conflict=null。现在识别下一处主栏目标题（包括改名的 h2）或明确设施标题并停止；仍在真实费用区中拒绝重复总计，缺少任意分项时冲突保持未知。已验证两个 6 小时离线观测后，楼盘级费用仍为 €310–330 且 fee_conflict=true，不作为房型具体费用。

新增完整页面结构重建 fixture：保留房型区、费用区、设施重复 Laundry、FAQ、预订副本和页尾边界；并非原始官网 HTML 下载。新增回归先在旧代码复现失败，再验证修复。

## 非价格字段：覆盖率审计

目录 81 个房型，以下为既有确认数据（不等同自动更新成功率）：

| 字段 | 既有资料 | 无资料 |
|---|---:|---:|
| 独立厨房（含明确共享） | 67/81 | 14 |
| 独立卫浴 | 67/81 | 14 |
| 家具配置 | 73/81 | 8 |
| 面积/面积范围 | 78/81 | 3 |

所有 81 个房型有精确主来源 URL 指派，31 个主 URL，另有 9 个费用、规则、发现等来源，总计 40；默认全部未授权。14 个 Codomo 厨卫字段、Java/Sloten 的 3 个面积、Brinktoren 等 8 个家具字段不能仅凭房型名称猜测。

独立审查使用仓库已有 2026-09-24 官网 DOM 归档（`data/raw/live-audit-2026-09-24/{se-property-dom,xior-karspeldreef-dom,xior-naritaweg-dom}.html`），按 canonical URL 和精确房型对照；13 个房型取值与已核实数据匹配如下：

| 字段 | e4a8fae | 修复后 |
|---|---:|---:|
| 独立厨房 | 7/13 | 13/13 |
| 独立卫浴 | 7/13 | 13/13 |
| 家具 | 5/13 | 13/13 |
| 面积两端 | 7/13 | 13/13 |

- Student Experience [Minervahaven](https://studentexperience.com/student-housing/amsterdam/minervahaven/)：接受分行月租标签；房型卡由精确名称、面积和包含费用的明确标识确认，单独租金漏读不能阻止面积、家具更新。同一楼宇明确声明全部 studio 有独立厨房和卫浴且无房型矛盾时方可确认。
- Xior Naritaweg：只在匹配已知房型的标题具有明确 Furnished/Unfurnished 后缀时识别家具，矛盾特征不确认。
- OurDomain：支持房型专属资料的组合厨卫说明、明确独享/套内卫生间以及家具描述；仅有普通厨房设备或 Equipped 不作推断，公共区/页尾信息不填入房型；明确矛盾不确认。
- [Xior Brinktoren](https://www.xiorstudenthousing.eu/netherlands/amsterdam/brinktoren-student-accommodation/)：确切房型结构的 Kitchenette + Private bathroom 可确认该房型的厨房，非其他来源或共享声明；楼盘 Furnishings 费用不等于每个房型家具配置。
- 即便已有资料，也可能因官网语言变动、渲染或身份匹配而漏抓。原始 25 页 Codex 回放素材不在本工作区，不能将三页 13 房型复验外推为全部房型的通过率。其他公开来源需继续获得合规运行许可并用实际页面回放复验。面积上下界跨轮次一致性、其他提供商通用声明的范围和变体可在后续单独扩展回归，未宣称完成。

无虚构数据；无实时抓取、生产发布、通知或额外成本。需要经相应来源许可后再进行 48–72 小时定时真实测试。

独立代码复核另外发现否定句、相关房型内容及相互矛盾的标签可能被新规则误识别；已增加反例并修复：不确认否定或不适用于全体的描述，相关房型区截断，同一字段矛盾时不以标题或其他描述恢复原值。
