> 历史 Phase 1 文档。当前 18 条名录及单一 gis.html 整合以 [atlas-integration.md](atlas-integration.md)、[atlas-sources.md](atlas-sources.md) 为准；本页原两点验收记录仅作为历史依据。

# Amsterdam Student Housing Intelligence — GIS Data Foundation

交付日期：2026-09-23。范围仅为最新请求的 **Phase 1: GIS data foundation**。此前 GIS 页面原型仍在仓库中，没有继续开发、验收或启动；旧 `gis-migration.md` 的 Web GIS Phase 1 计划不再代表本次范围。

## 现状与接入位置

已检查运行代码、两家适配器、统一 Listing、后台状态、历史 reducer/repository、通知与 dashboard、原测试、此前 GIS 文件与公开地址证据。业务报告、依赖缓存和旧压缩包不作为运行源码。

目前是 Chrome MV3 扩展，无服务器数据库：

```text
OD / OC 官网
    ↓ content.js + providers/（只读房型解析）
background.js（调度、退避、发送方校验、标签页保护）
    ↓ normalize / history reducer
chrome.storage.local（最新状态、房型版本、事件、可用时段）
    ↓ 未来只读导出/数据服务，用 building_id 关联
标准化静态楼宇数据 + 独立动态 observations
    ├── QGIS：空间分析与人工验证
    └── Web Map：Leaflet / MapLibre（不依赖 QGIS）
```

本次静态路线已实现：

```text
data/raw/pdok/                          既有公开查询原始证据
    ↓ 人工核对并整理，不自动替换模糊匹配
data/processed/student_housing_buildings.json  唯一可编辑的规范源
    ↓ scripts/export_student_housing.py
gis/exports/student_housing.geojson     QGIS 和未来网页共用
gis/exports/student_housing.csv         平面属性/坐标表
gis/exports/student_housing.csvt        CSV 数值/日期类型提示
gis/exports/validation_report.json      数量、缺失值和内容校验和
```

没有添加运行时抓取、数据库、QGIS Python API、账号、网络依赖或市场分析。GeoPackage 这次不生成：两条记录无需引入 GDAL/GeoPandas 安装成本；需要时可在 QGIS 手动另存为 GeoPackage。现有 monitoring 运行文件不变。

## 数据模型

每行代表一个公寓项目的楼宇/接待处参考地址。OD South East 包含多个建筑，当前点不是其所有建筑的几何中心或具体学生房间；不能把两行解释为两套可租房源。

| 字段 | 类型 | 含义 |
|---|---|---|
| id | string | 稳定 building_id；不使用数组序号或可能变化的名称 |
| name / provider | string | 项目名称；沿用 domain / campus 平台键 |
| address | string/null | 公开地址，不是租客地址 |
| latitude / longitude | number/null | WGS84；必须成对存在或成对为空 |
| room_type | string/null | 楼宇级类型；目前多户型，留空 |
| rent_min / rent_max | number/null | 可选、有来源和日期的月租参考，不是实时租金；当前都为空 |
| provider_url | HTTPS string | 原平台官方房型入口 |
| city / country | string | Amsterdam 或 Diemen / NL |
| location_precision | enum | 当前 property_contact_address，非 unit |
| address_source | HTTPS string/null | 官方地址来源 |
| coordinate_source / coordinate_record_id | string/null | PDOK / BAG、原始地址记录 ID |
| coordinate_evidence_file | string/null | 原始证据的仓库相对路径 |
| verified_at | YYYY-MM-DD/null | 仓库先前核实日期 2026-09-14，不是本次导出日期 |
| rent_source / rent_verified_at | string/null | 未来有参考租金时的来源与核实日期 |
| rent_note | string/null | 当前未核实楼宇级租金的说明 |
| is_sample | boolean | 两条均为 false；未来示例数据必须明确标记 |

无坐标的记录保留为 GeoJSON `geometry: null`，不消失、不落在 (0,0)。GeoJSON 属性保留 null，CSV 用空单元格。`.csvt` 指定 Real/Date 等类型；部分 QGIS 版本对全空 GeoJSON 属性可能推断为文本，以数据契约为准。

GeoJSON 遵循 RFC 7946：WGS84、Point、坐标数组始终 `[longitude, latitude]`，不添加已弃用的顶层 `crs`。数据源和验证报告明确 `EPSG:4326`。QGIS 可能将同一 WGS84 经纬度表示标成 OGC:CRS84；不要因此交换数组顺序。[GeoJSON 标准](https://datatracker.ietf.org/doc/html/rfc7946)

生成器的 Amsterdam 合理范围校验为经度 4.4–5.4、纬度 52.0–52.7，用于捕捉颠倒坐标或误定位，不是 10 km 筛选，也不是行政边界；换城市时需显式修改范围和测试。

## 静态与动态分离

静态源仅存位置和有日期的参考属性。原监测中的当前租金、available、数量、last_checked 和 listing 身份继续留在原存储，不能写回静态表冒充长期属性。

未来合同见 `gis/schemas/monitoring-observation.schema.json`：

- `building_id` 外键连接静态 id，`provider` 必须与 building 对应。
- `timestamp` 为实际观察 UTC 时间；`observation_id` 用于去重，不用导出时间覆盖。
- `availability_count` 为真实单元数量或 null。当前房型页面即使出现可选按钮也不能推算数量。
- `available_floorplan_count` 与单元数量分开；`granularity` 明确 floorplan/unit/building。
- `rent` 带 EUR 和 rent_basis；房型范围不能压成一个准确值。
- unknown/网络错误保持计数 null，不能自动成为 0。

`monitor-building-links.json` 提供未来关联的稳定 ID 与现有 building 名称；它是设计合同，不是本次安装到监测器的新配置。未知映射应保留为未匹配，不能仅按 Provider 随意分配到任一建筑。

原历史 versions/events/episodes 可继续使用；下一阶段先做只读导出，将其映射为 observations，不改写历史首次出现时间。多城市/多设备确有需求时再迁移 PostgreSQL/PostGIS。

## 重新生成

在项目根目录使用 Python 3.10+（无需安装第三方包）：

```sh
python3 scripts/export_student_housing.py
python3 scripts/export_student_housing.py --check
python3 -m unittest discover -s tests -p 'test_gis_*.py' -v
```

源文件修改后重新运行第一条。`--check` 检查所有交付物与规范源是否一致，不写文件；有缺失或改动时退出码非 0。脚本默认路径相对于脚本所在仓库，使用绝对脚本路径时可从任意目录运行。

```sh
python3 scripts/export_student_housing.py --source /path/to/buildings.json --output-dir /path/to/exports
```

输出稳定排序、无导出当前时间，所以相同源产生相同字节。先验证完整数据再写，失败不覆盖已有输出；每个文件原子替换，多文件不是数据库事务，可用 `--check` 检查中途退出造成的不一致。不要手改生成文件；在规范源中修改并重新导出。

## 未来网页的数据边界

未来静态服务器即可提供同一 GeoJSON，Leaflet/MapLibre 读取 FeatureCollection；图层用 id 匹配独立动态响应。QGIS 是可选分析工具，不参与网站启动。若 QGIS 中编辑数据，应人工审核后回填规范源并重新生成，不能产生两个互相漂移的主数据源。

Phase 2 建议先实现只读 monitoring observation 导出和 building_id join，再设计小型地图消费它。租金筛选要处理 null 和范围；当前可用必须检查时间新鲜度与故障状态。大学/交通/超市、可达性、热力图、历史统计都保留为后续工作，本次未实现。
