# 在 QGIS 中检查统一 Atlas 数据

本说明用于人工操作；开发过程没有启动或控制 QGIS GUI。QGIS 可直接读取 GeoJSON。[QGIS 官方数据加载说明](https://docs.qgis.org/3.44/en/docs/user_manual/managing_data_source/opening_data.html)

## 1. 打开数据

1. 打开 QGIS，新建空项目。
2. 将 `gis/exports/student_housing.geojson` 拖进地图窗口；或用 **图层 → 添加图层 → 添加矢量图层**，选择该文件。
3. 右键新增图层 → **缩放至图层**。属性表应有 **18 条记录，其中 15 个 Point、3 个空几何**；OD Diemen 与 OC 点位重合，肉眼不一定能区分 15 个符号。不要把 `.json` 规范源当作 GeoJSON 打开。

## 2. 核对 CRS

右键图层 → **属性 → 信息/源**，检查坐标参考系为 **EPSG:4326 — WGS 84**（部分读取器显示等价的 OGC:CRS84）。这是经纬度角度，不是米。

项目右下角可以使用 EPSG:3857 以叠加网络底图；QGIS 会重投影显示。项目 CRS 与数据源 CRS 不必相同。不要把源数据直接“指定”为 EPSG:3857，也不要交换坐标。

## 3. 检查属性

右键图层 → **打开属性表**。核对：

| id | provider | 地址 | longitude | latitude |
|---|---|---|---:|---:|
| domain-south-east | domain | Markelerbergpad 5, 1105 AW Amsterdam | 4.9578199 | 52.2977721 |
| campus-diemen | campus | Dalsteindreef 6002, 1112 XJ Diemen | 4.95737819 | 52.32943687 |

上述两行是保留的监测物业示例，其余 16 行见 atlas-sources.md。`rent_min`、`rent_max` 为 NULL 是正常结果；有坐标的 `verified_at` 为 2026-09-23。未定位项目坐标为 NULL；is_sample 均为 false。可按 provider 分类符号，按 building_id 查找项目。

## 4. 确认位置

- 上表示例两点都在 Amsterdam 市中心东南方向；其他项目分布于 Noord、West、Zuidas 等区域。
- OurDomain 点应比 OurCampus 更靠南；两者经度接近，纬度不同。
- 在 **浏览器面板 → XYZ Tiles → OpenStreetMap** 添加底图（如该默认连接存在），放在房源图层下面，放大核对 Markelerbergpad / Dalsteindreef。加载底图需要网络，离线仍可检查坐标表。
- 可通过属性中的 `address_source` 查看官方地址，并对照 `coordinate_evidence_file` 中匹配记录的 `centroide_ll`。不要仅凭底图看起来合理就认定是具体房间位置。

这些是物业、接待处或官方门牌范围内的 BAG 地址参考点。它们不表示套数、当前空房或完整市场覆盖。Brinktoren、Java Eiland / Sumatrakade、Sloten / Leuvenstraat 没有经核实坐标，只出现在属性表，不在地图上。OD Diemen 与 OC 共享接待坐标，可在属性表分别选中查看，不能合并成一个项目。

## CSV 备选

使用 **图层 → 添加图层 → 添加分隔文本图层**，选择 `student_housing.csv`，分隔符逗号、UTF-8，几何选择点坐标，**X = longitude，Y = latitude，CRS = EPSG:4326**。同目录 `.csvt` 提供属性类型提示。不要将 CSV 直接拖入后只得到普通表格而误以为坐标丢失。

## 可选 GeoPackage

若希望在 QGIS 内保存图层：右键图层 → **导出 → 要素另存为**，格式选择 GeoPackage，文件名 `amsterdam_housing.gpkg`，图层名 `student_housing`，CRS 选 EPSG:4326。这是可选分析副本；规范源仍是 `data/processed/student_housing_buildings.json`。

后续编辑规范源并重新运行导出脚本后，重新加载 QGIS 图层以查看更新。现有监测器与 gis.html 都不需要启动 QGIS；导出脚本会同时更新扩展内同字节 GeoJSON 副本。
