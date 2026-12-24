# AHI architecture

The academic build follows the top path. Website assets are copied from an explicit allowlist. Its preview rejects the private lead endpoint and its browser ignores extension messages. The device path requires a separate build, installation, permitted source access and explicit local start.

```mermaid
flowchart TD
  Facts[Curated facts and geocoded addresses] --> Build[Validated catalog projection]
  Media[Maps and credited media] --> Build
  Build --> Site[Trilingual directory and GIS]
  Site -->|User follows link| Official[Provider website]
  subgraph Device [Optional Chromium profile]
    Select[User selects targets] --> Schedule[Alarms and dedicated tabs]
    Schedule -->|Read only| Adapter[Content scripts and provider adapters]
    Adapter --> Validate{Source and completeness}
    Validate -->|Blocked| Pause[Pause affected target]
    Validate -->|Valid| Normalize[Canonical IDs and observation time]
    Normalize --> History[Local storage and history reducer]
    History --> Alerts[Local browser alerts]
    History --> Summary[Read-only summary with freshness]
  end
  Summary -. User enables pairing in device build .-> Site
```

Shared cloud collectors, mail delivery and optional development bridges are outside the academic build. A browser profile is not a server archive.

## Earlier implementation notes


## 实际运行流

```mermaid
flowchart LR
  Pages[官方房型页面] --> Adapters[OD / OC Adapter]
  Adapters --> Reports[兼容的 plans 报告]
  Reports --> Worker[后台验证发送者与调度]
  Worker --> Legacy[原状态比较]
  Legacy --> Browser[独立浏览器通知层]
  Worker --> Normalize[Adapter.normalize / Listing]
  Normalize --> Reducer[历史变化计算]
  Reducer --> Repository[按 Provider 存储]
  Repository --> History[历史页面与导出]
```

Chrome 内容脚本不支持声明式 ES module，因此共享 model 与 Provider 使用无依赖的 globalThis 注册方式。worker 和页面通过 `providers/index.js` 引入相同实现，避免两份解析规则。`parser.js` 为旧消费者保留 parse 接口，非第二套解析器。

Adapter 契约：`id/name/url/building/city`、`matches(url)`、`parse(document) -> {error, plans}`、`normalize(plan, observedAt) -> Listing`、`targetNames(settings)`、`focus(document,name)`。抓取/解析不发通知、不读历史、不读用户资料。新增平台最终还需更新 registry 和 Chrome host/content-script 许可，并非仅投放一个文件即可。

## Listing v1

| 字段 | 类型 / 语义 |
|---|---|
| schema_version | 1 |
| provider / listing_id | 平台 ID / 平台命名空间内稳定身份 |
| entity_type | floorplan；未来真实单元为 unit |
| unit_id / source_id | 当前 unit_id 为 null；source_id 仅真实页面房型 ID |
| identity_basis | provider_floorplan_id 或 normalized_floorplan_name |
| building / city / address | 楼宇、城市、地址；地址未知为空 |
| latitude / longitude | 可空数值对，WGS84 经/纬度约定，当前不生成坐标 |
| rent / rent_min / rent_max | EUR 数值或 null；范围不填 exact rent |
| currency / rent_basis / rent_raw | EUR、advertised_floorplan、观察到的标签；不宣称全部为含费用租金 |
| service_cost / surface_area | 月服务费与平方米，未知为 null |
| room_type / available_date | 房型名称 / YYYY-MM-DD 或 null；不推测日期 |
| first_seen / last_seen | 仓库首次/最后实际读到该实体的 UTC ISO 时间；normalize 阶段为空 |
| availability_status | available / unavailable / unknown，最近有效实体观察的状态 |
| observed_at / original_listing_url / evidence | 本次观测时间、规范化官方源 URL、截断按钮标签 |

页面失败会保留 listing 的上次事实而非改为无房；必须结合 provider health、last_seen、uncertain_since 使用。无法仅凭 availability_status 判断现在有房。第一阶段不进入具体 availableunits 页面，所以面积、日期、房号即使在其他页面存在也不会被假填。

## 历史存储与事件

键：`housingHistoryV1:<provider>`。数据有 `schema_version/provider/revision/next_event_sequence/started_at/last_observed_at/listings/events/coverage`。每次写入一个平台完整值，避免跨多个 key 的半提交。repository 内按平台串行读改写；生产只允许 background 写入，扩展页面仅查询。Chrome 存储不是分布式数据库，不能支持多设备并发写。

每个 listing record 保存：

- 当前统一 listing（含原始首次时间）。
- `last_confirmed_status/at`，把 unknown 和最近明确状态分开。
- `ever_available`，首次可选产生 NEW，明确不可用后再可选产生 RETURNED。
- `uncertain_since`，采样错误、长时间间隔、实体缺失时设置。
- `versions`：状态/金额/日期/空间字段相同的连续采样压缩为 first_at/last_at/samples/values。
- `episodes`：opened_at、last_available_at、closed_at、observed_duration_ms、has_observation_gap、start_is_left_censored、previous_unavailable_at。

全局 `coverage` 压缩重复健康/错误观察，并标记长间隔和存储失败恢复后的 gap。关闭浏览器未产生采样；下次采样根据间隔识别缺口，不补造缺失事实。

事件持久化与 listing 更新在同一平台值中完成。事件含单调 sequence、provider:sequence 形式的 event_id、类型、listing_id、entity_type、observed_at、before/after。同平台同时间或更早批次被忽略；不同时间相同事实更新 last_seen 和采样数，但不重复生成事件。

| 类型 | 条件 |
|---|---|
| NEW_LISTING | 实体第一次被观察为 available，而非仅存在于长期目录 |
| LISTING_REMOVED | 最近确认 available 后明确观察为 unavailable |
| LISTING_RETURNED | 曾经 available、之后明确 unavailable，再次 available |
| PRICE_CHANGED | 相同身份、双方非空的金额字段发生数值变化 |
| AVAILABILITY_DATE_CHANGED | 相同身份、双方非空日期变化 |

从 null 获取字段或丢失字段只保存 version，不推定真实价格/日期改变。验证码/错误/缺行不生成 REMOVED。unknown 后恢复 available 不生成 RETURNED。第一阶段 floorplan 页面声明为非完整 unit 库存，不能做“本次没抓到就下架”的集合差分。

## 时间分析的准确性

`first_seen` 是首次观测时间，不是正式发布时间。初次观测已经可用的 episode 标记左删失（start_is_left_censored）。实际下架时间只知道在 last_available_at 之后、closed_at 之前。`observed_duration_ms` 是两次观察到可用之间的跨度，不是上架至被租走的真实耗时；存在 gap 时也不代表持续在线。

统计“发布频率”只能使用 NEW/RETURNED 的观测频率。按钮数量变化仍保留原提醒行为，但不伪造新 unit。未来添加 unit 数据后必须按 entity_type 分组统计，并排除删失和缺口或使用适当区间方法。

## 容量与故障

每平台 2 MB，字节测量包含 key和值。容量满/存储写失败不删除数据、不停止原监测；面板展示 historyError。独立键不会覆盖 housingWatchV1 或租客资料。原运行日志仍只保留 100 条，这和长期领域事件是两套数据。完整 JSON 导出包含所有已存储数据，普通历史查询只截取最近 100 events / 30 coverage 段。后续需分页 listings/versions，当前规模仅两处楼宇房型。

## 消费边界和将来的 API

当前可信扩展消息 `get-history {site, export?}` 提供查询；仅允许扩展来源访问。不是公开 HTTP API。历史页面实际消费领域事件。原通知 transport 已独立，但仍消费原房型指纹 transition，以保留原用户行为；本阶段不双重发送通知。

下一步通知服务可按 provider + event sequence 读取、记录消费游标与投递键 `event_id:channel:recipient`。需要 outbox、投递失败重试和凭证管理后才能承诺可靠 Telegram/Email/Push 投递。当前没有远端通知消费者和 exactly-once 承诺。

## PostgreSQL / PostGIS 设计方向（未部署）

多用户、跨城市或容量接近上限时再引入服务端。按租赁业务对象拆成 providers、properties、listings、listing_versions、availability_episodes、monitor_runs、listing_events、notification_deliveries。唯一身份为 `(provider, listing_id)`，事件 ID 迁移时保留；时间使用 timestamptz，金额 numeric，不用浮点做财务累计。当前 JSON 可作为版本化迁移输入，但本阶段没有 importer。

geometry(Point,4326) 与 GiST 索引支持边界过滤；距离计算使用 geography 或适合区域的投影。保留 coordinate_source/accuracy/geocoded_at，楼宇中心不冒充具体房间位置。原始经纬度只是兼容入口，尚无地理编码任务。

未来查询可以表达：城市、租金口径与上限、可租日期、bbox/用户 polygon、目的地坐标、travel_mode、最大时间。具体 UvA 校区必须指定；骑行 25 分钟需路线或等时圈服务，不用直线距离乘固定速度替代。公交须带出发时间，缓存要包含交通方式、时刻和路线数据版本。适配度分数解释权重与缺失数据，不能让未知资格/费用默认合格。

不在扩展内放数据库连接或通知密钥；容器和环境变量应随服务端实现一起引入。
