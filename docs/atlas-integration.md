> 本文件记录前一阶段 Atlas 整合；当前监测范围已由 [六目标报告](six-property-monitor-report.md) 更新，原 OD/OC 范围描述属于历史记录。

# 单一 GIS Atlas 架构

现有 `outputs/Amsterdam-Housing-Watch/gis.html` 是唯一产品 GIS 界面。保留 Leaflet、三栏布局、导航、半径圈、OD/OC 房型历史和原监控面板。本次没有第二个网站、公开部署、新监控器或自动申请。

## 之前的结构

Chrome MV3 background 调度 OD/OC provider，内容脚本提取房型，统一 Listing 写入独立的本地历史仓库，通知另有模块。GIS 原型通过 service 读取历史，并在 properties.js 维护两栋地址，运行时 geocoder 获取坐标。Phase 1 Python 管线独立生成两栋楼宇 GeoJSON，原型尚未使用它。

## 现在的数据流

```text
官方物业来源 + PDOK/BAG 证据
  → data/processed/student_housing_buildings.json（唯一可编辑名录）
  → scripts/export_student_housing.py
      ├─ gis/exports/student_housing.geojson → QGIS
      ├─ gis/exports/student_housing.csv + csvt
      └─ outputs/Amsterdam-Housing-Watch/gis/exports/student_housing.geojson
           → registry.js → data.js → gis.html / Leaflet / 右侧详情
Chrome storage 中的 OD/OC 历史 → service.js（只读适配器）→ data.js
```

Chrome 扩展不能读取自身安装目录外的文件，所以导出时生成一个**字节完全相同的打包副本**。副本不手工编辑，`--check` 和测试检查一致性；这不是第二套数据。源与自定义输出目录的临时导出不会改动扩展打包文件。

没有楼宇经纬度常量保留在前端 JS。properties.js 仅保留 Dam 地图参考中心、距离圈及精确关联函数。geocoder.js 为原工具保留，但 Atlas 不再调用在线地理编码，不在打开页面时新增网络地理编码请求。

## 数据契约

- `id` 与 `building_id` 相同，为稳定项目键。`name/provider/address/postcode/city/country` 是静态资料。
- `latitude/longitude` 与 GeoJSON Point 坐标一致，顺序 `[longitude, latitude]`，WGS84；未定位为 geometry=null。
- `housing_type/student_only/audience/eligibility` 描述物业及资格；student_only 是 true、false 或 null，未知不自动当作混合或学生专属。
- `room_type/rent_min/rent_max` 是已核实的楼宇级参考信息，未知为 null。租金引用需要来源和日期，不混入实时价格。
- `status` 为 active、coming_soon、closing、inactive 或 null；opening_date、closing_date 未核实为 null。active 不表示当前有房。
- `official_url/source_url/source_checked_at/address_source/eligibility_source/status_source` 保留来源。
- `coordinate_source/coordinate_record_id/coordinate_evidence_file/coordinate_matched_address/verified_at/location_precision/location_note` 保留坐标证据与限制。
- `monitor_supported/monitor_building_name` 是明确绑定，仅 OD South East、OC 为 true。原始历史尚无 building_id 时用 provider + 完整 building name 精确关联；有 building_id 时直接校验 ID 与 provider。未知关联不会按 provider 猜测。

实时读取时附加 availability_status、available_floorplan_count、last_checked；这些**不写回静态 GeoJSON**。availability_count 始终 null，因为现有解析器只有房型粒度，不能代表公寓套数。监测停止、过期、错误或导入文件均不计为当前可用。某个平台读取失败不会阻断另一个；Chrome 连接失败仍显示静态名录并提示。

## UI 行为

六个平台的颜色与图例来自同一 metadata 表。提供平台、学生专属、非学生专属和支持监测筛选。楼宇层与房型层分开；“仅显示已确认可用”只约束房型记录。价格筛选对楼宇和房型分别应用各自已知价格，楼宇价格未知不会吞掉有报价的实际房型记录。

未定位楼宇在列表注明“未定位”，不参与半径点数，不填入零坐标。列表保留未定位记录供查阅，无法断言其满足半径。相同坐标用聚合点保留，可以用楼宇列表直接选取。标记点击更新右侧面板，没有默认弹窗。详情中的房型数不称为房间/套数。

本次同时修复原地图启动错误：未挂载的 Leaflet circle 不能调用 getBounds；改为 LatLng.toBounds。相同数据刷新不重建标记，保留用户展开的聚合状态。

## 开发和使用

```sh
python3 scripts/export_student_housing.py
python3 scripts/export_student_housing.py --check
node scripts/test.mjs
node scripts/serve-gis.mjs
```

Python 3.10+ 标准库，Node 22+。完整测试需要已有 dev dependency linkedom；无新增运行依赖。可用 GIS_PYTHON 指定 Python 路径。预览仅绑定 127.0.0.1，打开 http://127.0.0.1:8765/gis.html。这是同一份扩展页面的预览，无实时 Chrome 监测权限；需要实时历史时，在 Chrome 扩展管理页重新加载原扩展，再打开“空间探索”。不要直接 file:// 打开模块页面。

## 未来公开网站

保留 registry.js、spatial.js、data.js、map.js、views.js 与相同 GeoJSON；将 client.js 中的 Chrome 传输替换成只读 HTTP observation adapter 即可。地图渲染与空间计算没有 Chrome API。后续若引入 API/数据库，可按 building_id 输出观测，继续保留静态与动态层分离。QGIS 永远只是消费数据的分析工具，不是网页运行依赖。

本次不实现服务器、公开域名、账户系统、新 Provider 监控或交易。完整来源、遗漏与不确定性见 atlas-sources.md；手动 QGIS 核对见 qgis-quickstart.md。
