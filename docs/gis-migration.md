> 历史计划：本文件记录上一轮 Web GIS 原型范围。2026-09-23 用户将当前任务改为仅 GIS 数据基础；最新交付见 [gis-foundation.md](gis-foundation.md)。本文所列地图功能不代表已经完成验收。

# GIS 审计与分阶段迁移（2026-09-14）

## 开发前检查

- 现有存储是 Chrome local storage，并无 PostgreSQL/backend。每 Provider 有稳定 listing、versions、events 和 episodes，已经具备 Listings / ListingSnapshots / ListingEvents 的逻辑分层。
- 地址、latitude、longitude 目前在原始 Listing 中为空。不能只接一个地图后宣称有真实房源点位。
- 现有 dashboard 是无构建步骤的原生 ES modules，监测与历史页独立。第一阶段继续用此结构，避免为 React 改写所有页面；GIS 数据服务、空间计算和视图分离，以后可以替换为 React 组件。
- 页面实际采集的是 floorplan，不是具体 unit。多个房型会落在同一处楼宇参考点；聚合数字只表示房型数，不能视为房间数量。

## 本次 Phase 1

1. 建立 property registry，使用官网核实地址，标注地址来源、位置粒度。
2. 采用 PDOK 免费官方地址服务；邮编、门牌、街道、城市严格核对后接受 WGS84 坐标。按规范地址持久缓存，失败退避；不在 monitor 中等待 geocoding。
3. 新增独立 GIS 数据读取服务，读取既有历史并与位置表连接；不改写旧 snapshots，不因补坐标产生市场价格或可用性事件。
4. Leaflet 1.9.4 + MarkerCluster 1.5.3 固定版本本地打包。PDOK 荷兰 BRT 底图只按当前视口取瓦片；无地图 API key、无第三方远程 JS。
5. Amsterdam Centrum 使用 Dam 广场附近的明确默认参考坐标，而不是声称精确行政中心。Haversine 球面距离及 2/5/10 km 半径图层；默认筛选 10 km。
6. 当前可用房型、平台筛选、聚合、popup、详情与数据质量提示。停止/过期/未知状态不计入“当前可用”。空数据保留为空；楼宇参考点另设图层，不伪装成可租房源。
7. 保留旧测试并增加距离、缓存、匹配、故障隔离、过滤和页面测试。保留修改前运行代码备份。

## 后续顺序（本次不抢先实现）

Phase 2：历史下架图层、7/30/90 天过滤、时间滑块。按 versions 重建时间点，结合 coverage 表示不确定；不可假定两次观测之间始终可用。

Phase 3：release frequency、time-to-disappear、rent/supply trends。分开 floorplan/unit，并标记初次已可用、未结束和采样中断的删失样本。先定义时区 Europe/Amsterdam 和统计口径。

Phase 4：有足够分散点位和准确面积后做热力图、price/m²、任意中心/半径与 polygon。两处楼宇的房型重叠不能包装为 Amsterdam 市场密度。

Phase 5：按具体校区/工作地点接路线、骑行、公交和等时圈，再扩城市。

## PostGIS 条件与契约

当前两处物业没有必要安装数据库。数据服务返回 GeoJSON Point，顺序严格为 `[longitude, latitude]`，同时返回坐标来源和楼宇粒度。未来 properties 保存 `geometry(Point,4326)`，建立 GiST 空间索引；可另建 geography 表达式索引用于米制 ST_DWithin/ST_Distance。API 查询过滤由服务端统一执行，前端继续消费相同 FeatureCollection。

缓存独立于市场时间序列。迁移时先导入 properties 和 geocoding provenance，再导入 listings/versions/events；不将地理编码完成时间当作房源首次出现时间。无地址/定位失败的记录继续保留在非空间查询结果，并单独统计数量。

## 核查来源

- https://www.thisisourdomain.nl/amsterdam-south-east/contact — Markelerbergpad 5, 1105 AW Amsterdam
- https://www.ourcampus.nl/en/contact — Dalsteindreef 6002, 1112 XJ Diemen
- https://www.pdok.nl/pdok-locatieserver — 官方免费地址服务
- https://api.pdok.nl/bzk/locatieserver/search/v3_1/ui/ — 地址 API
- https://www.pdok.nl/introductie/-/article/basisregistratie-topografie-achtergrondkaarten-brt-a- — BRT 底图
- https://leafletjs.com/download.html — 1.9.4 稳定版
- https://github.com/Leaflet/Leaflet.markercluster — 聚合插件
