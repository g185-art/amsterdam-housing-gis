# 房型收藏、比较与提醒

模块随网站静态包和扩展 ZIP 提供。未接入界面、Cloudflare、通知渠道或定时任务。无新增依赖。Node.js 22 及以上可在项目根目录运行以下命令。

```sh
node scripts/room-planner.mjs list
node scripts/room-planner.mjs save domain-diemen domain-south-east:type:1101569
node scripts/room-planner.mjs track domain-south-east:type:1101569
node scripts/room-planner.mjs filter '{"query":"Studio","savedOnly":true,"campus":"vu-main","maxBikeMinutes":45,"maxMonthly":150000,"sort":"asc"}'
node scripts/room-planner.mjs compare domain-south-east:type:1101569 domain-diemen:type:1113962 domain-diemen:type:1106316
node scripts/room-planner.mjs alerts
node scripts/room-planner.mjs reset
```

默认状态文件为 ~/.ahi/room-planner.json，可用 AHI_PLANNER_HOME 指定其他目录。favorites 列出收藏与追踪清单。remove 取消收藏，untrack 关闭降价提醒，dismiss 确认已读，后三项都接受 ID。reset 仅清除筛选。命令行与浏览器使用各自的本机存储，没有账号同步。环境变量 AHI_V0_FILE 可提供本地完整 V0 快照，缺省时所有可租状态均为 unknown。不要把快照或本地偏好提交到 Git。

## 模块调用

```js
import {createPlanner,campuses} from './model/room-planner.js';
const planner=createPlanner(catalog,{storage:localStorage,snapshot});
planner.favorite(roomId);
planner.track(roomId);
const rows=planner.filter({mode:'watchAuto',availability:'available'});
const columns=planner.compare([roomId,otherRoomId]);
```

catalog 来自 website/catalog.json。snapshot 只接收已验证的 V0 数据，可为 null。每次刷新目录、监测数据或到达时效阈值时重新创建实例。读取 persistent 确认偏好是否保存。存储不可读时仅在内存中使用。每个实例使用独立快照，避免多标签页同时写入。查询字段包括 query、provider、mode、availability、maxMonthly、sort、savedOnly、campus、maxBikeMinutes。按月支出下限排序，两种方向下待核实项均置后。房型收藏与整栋收藏相互独立，仅收藏的具体房型可以开启降价追踪。

- 金额均为整数欧分，命令行列表 monthlyFromEur 单独转换为欧元。monthly.low 为估算起点，high 缺失代表没有可靠上限。整栋费用范围不能证明单元实际收费。含费报价按公布价计一次。历史、动态、过期、冲突及未核实价格不进入月费排序有效区间。rentCheckedAt 与 feeCheckedAt 分开，缺少专项费用日期时保留 null。buildingCheckedAt 只代表楼盘资料。
- 每次载入目录，对比同来源、同租金口径、有更新核实时间的房型租金。只对明确开启追踪的房型记录本机提醒。未改变的价格保留未读提醒，重复加载不会产生重复记录。此机制依赖后续已核实目录更新，不主动访问官网或发送消息。
- 仅对支持自动查房且有新鲜 VERIFIED 证据的房型标为 available。标为 unavailable 需要本轮房型级显式无房，单套无房、空响应、旧观测与断线均不足以推断。公告和人工核实来源保留 unknown。
- 通勤按直线距离乘 1.25 估算，骑行按 15 km/h，步行按 4.8 km/h，向上取整。未计轮渡等待、交通、线路阻隔或停车。坐标缺失返回 null。三处校园来源见 model/campuses.js 中的官网及 PDOK/BAG 链接。

## 2026-12-23 核价记录

15 个 OurDomain 详情页的 Base Rent 与 Service Charges 已逐项核实。Diemen Executive Studio 的 33–39 m² 长租页为 [Executive Studio](https://www.thisisourdomain.nl/amsterdam-diemen-apartments/executive-studio-diemen)，起价 €1,100，月费 €320–380。短租页展示 23–33 m²，不能混用。South East Studio Suite 只能核实基础租金，继续使用楼栋月费下限。Xior 三栋费用已复核，Karspeldreef 的公开总额仍与分项冲突，不合计。具体价格和费用来源分别见 source 和 feeSource。

回归测试执行 `node --test tests/room-planner.test.mjs`。
