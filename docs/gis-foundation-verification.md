> 历史 Phase 1 文档。当前 18 条名录及单一 gis.html 整合以 [atlas-integration.md](atlas-integration.md)、[atlas-sources.md](atlas-sources.md) 为准；本页原两点验收记录仅作为历史依据。

# GIS Phase 1 验证报告 — 2026-09-23

## 架构核查结论

OD/OC 分别由 providers/ 解析，content.js 向后台报告；background.js 管理 Chrome 专用页、重试、通知和可信消息；统一模型及历史模块保存房型状态、版本、事件和时段。不存在服务器数据库。旧 GIS 原型与静态数据基础分离，本次不继续开发它。

## 新增或更新内容

- `data/raw/pdok/*.json`：复制已有公开证据；`data/raw/README.md` 说明来源及核实日期。
- `data/processed/student_housing_buildings.json`：两条静态项目参考地址，带来源、精度和缺失信息。
- `scripts/export_student_housing.py`：Python 标准库验证、确定性 GeoJSON/CSV/CSVT 导出及 --check。
- `gis/exports/`：GeoJSON、CSV、CSVT、validation_report.json。
- `gis/schemas/`：未来动态观测 JSON Schema 和 building_id 映射合同；未连接到运行中的监测。
- `tests/test_gis_export.py`：10 项 Python 回归测试。
- `README.md`、`package.json`、`scripts/test.mjs`：加入项目名称、GIS 文档和统一测试入口；`.gitignore` 排除 Python 缓存。
- `docs/gis-foundation.md`、`docs/qgis-quickstart.md`、本报告与实施计划；旧 GIS 计划增加范围已变更的提示。

## 验证证据

实际运行：

```sh
python3 scripts/export_student_housing.py
python3 scripts/export_student_housing.py --check
python3 -m unittest discover -s tests -p 'test_gis_*.py' -v
node scripts/test.mjs
```

本机以 bundled Python 的绝对路径运行，并通过 GIS_PYTHON 告知统一测试入口。

结果：

- 生成及一致性校验成功：2 features，2 Points，0 unlocated，0 samples。
- 10 项 Python 测试通过：真实点坐标顺序、原始证据一致性、CSV 字段与类型、空坐标保留、重复身份和无效价格/坐标拒绝、确定性、其他工作目录可运行、drift 检查、验证失败保留已有文件。
- 原 13 项 DOM 解析回归通过；旧后台/资料授权/登录辅助测试通过；原有 13 项平台、历史、集成、页面测试全部通过。
- 修改前后的 SHA-256 清单一致：`outputs/Amsterdam-Housing-Watch/` 下 **55 个运行文件均未改变**。源站选择器、标签页刷新、原提醒行为和权限均未改动。
- 导出文件校验和与 validation_report.json 一致。

初始失败测试记录在 work/gis-foundation/export-red.log；基线、最终运行日志和完整性报告同目录。没有安装新依赖，没有修改 Chrome 用户存储。

## 验证边界

验证为数据结构、语义、CSV 回读、坐标来源、产物一致性和模拟 Chrome API 回归。未启动 QGIS GUI；本机没有 Fiona/GDAL Python 读取器，未声称做过该软件的实际导入验收。用户可按 qgis-quickstart.md 完成可视位置验证。

未重新加载用户 Chrome 扩展，也未重新访问 OD/OC 真实库存确认；代码保持不变与测试通过不能证明网站此刻有房或永久不改版。

坐标证据日期保留 2026-09-14；GeoJSON 的 WGS84 Point 使用 [longitude, latitude]。未知楼宇级房型、租金留 null，动态可用数量完全不在静态输出中。GeoPackage 为可选后续人工另存，不在本次交付。

## 自查结论

完成最新请求 Phase 1 的检查、数据模型、GeoJSON/CSV、可重复生成脚本、静动态分离设计、QGIS 说明和回归验证。未添加新 provider、历史统计、路线分析或新网站。
