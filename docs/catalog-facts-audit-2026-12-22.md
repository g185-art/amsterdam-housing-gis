# 官网房型资料采集器复查（Ke）

职责：本分支负责公开房型资料获取、更新、网站同步；独立 Work 草稿 PR #14 的 `tools/room-audit/` 保留为交叉核验工具，不运行第二套生产采集器。本次未读取或修改空房、实时库存、申请、通知、共享分支或线上部署。

## 已有目录覆盖（不是爬虫在线成功率）

| 字段 | 复查前 / 81 | 复查后 / 81 |
|--|--:|--:|
| 公开租金 | 51 | 51 |
| 面积或面积区间 | 78 | 78 |
| 最大入住人数 | 28 | 61 |
| 家具 | 62 | 73 |
| 独立厨房 / 卫浴 | 67 / 67 | 67 / 67 |
| 房东明确房补说明 | 0 | 13 |

37 个已登记官方来源；来源策略默认空，持续采集未启动。缺失字段不等于网站访问失败。

## 为什么缺

- Student Experience [Amstel](https://studentexperience.com/studios-amstel)、[Zuidas](https://studentexperience.com/studios-zuidas) 10 种房型的价目表明示 2025-03-01 生效，不把旧价格当当前价格。NDSM 表列 17 种现有公开报价，但未给新的生效日。
- Codomo 六栋 14 种房型的静态介绍没有可比月租，且 [Java](https://codomo.eu/homes/nl/en/amsterdam/java) 和 [Sloten](https://codomo.eu/homes/nl/en/amsterdam/sloten) 未发布精确房型面积。不能去预约/具体单元页推断整种户型价格或平均价格。
- Canvas 3 种房型和 Social Hub West 3 种住房没有固定、可比的公开月租；West 的 Superior Double 床位/入住容量字段相互矛盾，不自动选一个。Social Hub City 浏览器展示楼宇设施但当前没有学生房型资料卡，不以酒店房型代替。
- 尚余 20 条入住人数未知：Codomo 14 种、Xior 5 种、Social Hub West 1 种。对卧室数量、双人床和容量分别处理，不随意推算。

## 发现的代码缺陷与修复

1. 只按网页标题拆分会漏掉 Minervahaven 的普通文字房型卡。新增精确房型名称分块，面积、价钱、含费口径互相匹配后才接受。价格 1550、1750、1799、1849、1899、2099 来自[官方房型介绍](https://studentexperience.com/student-housing/amsterdam/minervahaven/)；这是含 VAT、能源等指定费用的起租价，不是基础月租。
2. 某些价目表没有人数，需要从 [Amstel](https://studentexperience.com/faq/amsterdam-amstel)、[NDSM](https://studentexperience.com/faq/amsterdam-ndsm)、[Zuidas](https://studentexperience.com/faq/amsterdam-zuidas)、[Minervahaven](https://studentexperience.com/faq/amsterdam-minervahaven) 的楼宇级 FAQ 交叉核验：官方明确所有这些 studio 仅一人入住。新增独立字段级来源和刷新时间，禁止详情页中其他文字覆盖该来源。Minervahaven 官方明确不可申请房补；其余三个官网只提到超过 12 个月的 Standard Studio 条件，不据此断言每个房型或每个申请人都符合。
3. 严格解析完整租金数字与月租周期；拒绝 malformed 数字和周租、不再使用前缀匹配猜房名或最后一个矛盾重复卡。应用专用资料来源映射；两个独立来源不能互相覆盖同一字段。
4. 新发现的含费价格、房补声明、人数和家具字段记录自己的来源；[Karspeldreef](https://www.xiorstudenthousing.eu/netherlands/amsterdam/karspeldreef-student-accommodation/) 三种和 [Naritaweg](https://www.xiorstudenthousing.eu/netherlands/amsterdam/naritaweg-student-accommodation/) 四种房型官网明确房补提示，不代表个人一定获得。Codomo 7EVEN、Europahuis、Twin、WFC 官网明确装修/家具信息，11 条家具状态更新，其他字段原核验日期不随之更新。
5. 原采集器只有 HTTP，不保证 JavaScript 渲染页面的资料已出现在原始 HTML。新增 opt-in 浏览器渲染模式，读取已批准房型详情，不使用验证码、预约或库存接口，未批准请求和跳转终止；目前仅离线测试路由规则，完整浏览器与真实官网尚未自动验收。默认仍无定时读取。
6. 新候选、缺失和请求失败不会覆盖最后已核验结果；只在两次一致后替换，旧值注明最后核验时间，逾期不显示为已刷新。明确报告访问审批未完成、HTTP 403/429 等状态、网络/超时、解析错误、未匹配房型、字段缺失/冲突，不把所有空白说成反爬。

## 验证边界

15 个独立离线采集测试（含月租解析、普通文字卡片、FAQ、来源隔离、陈旧数据、失败与保留上一值、浏览器请求路由）。18 个 Node 网站/接口回归通过。GIS 导出和扩展源检查通过。实际官网内容来自公开浏览/官方搜索；没有 37 个站点全部自动爬取成功的证据。尚未配置正式来源授权与云端目录存储、未执行上线。
