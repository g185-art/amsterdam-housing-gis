> 本文件记录前一阶段 Atlas 整合；当前监测范围已由 [六目标报告](six-property-monitor-report.md) 更新，原 OD/OC 范围描述属于历史记录。

# Atlas 整合验收 · 2026-09-23

## 自动化

完整运行 `node scripts/test.mjs`（GIS_PYTHON 指向缓存 Python）：退出码 0。

- 扩展语法、ES Module 引用、manifest 与本地 HTML 资源检查通过。
- 原 13 项 DOM 解析回归通过；原 background、profile、login-helper 测试通过。
- Node test runner 22 项通过：原 13 项模型/历史/页面/集成测试，加 9 项 Atlas 测试。
- Python GIS CLI 10 项通过，覆盖类型与坐标校验、空几何、证据核对、重复 ID、错误数据不覆盖、可重复生成、CSV 类型和导出漂移。
- 18 个 Feature；15 个 Point、3 个 null geometry；0 个 sample。无 legacy crs 成员，GeoJSON 坐标 [longitude, latitude]，源声明 EPSG:4326。
- QGIS 根目录 GeoJSON 与 Chrome 打包副本字节相同。前端 JS 不含楼宇坐标常量。

新增测试覆盖平台过滤、未知租金/资格、旧历史通过精确 building_id 关联、同平台不同物业隔离、过期/错误数据、Chrome 失败时静态回退、导入记录不算实时、地图全部定位记录进入图层、点击选择、无默认弹窗、安全文本与链接。

初始基线原监测测试通过，但 gis/exports 目录为空，导致 --check 失败；原脚本重新生成后再继续整合。另一个既有问题是在未挂载的 Leaflet circle 上调用 getBounds 导致初始化异常；先用失败测试复现，再改为 LatLng.toBounds。

## 浏览器实际检查

在本机 http://127.0.0.1:8765/gis.html 打开同一扩展页面：

- 页面、原三栏布局、Leaflet、PDOK 底图加载；抽查瓦片 naturalWidth=256。
- 平台筛选的记录数 / 点数：SE 4/4，OD 2/2，OC 1/1，TSH 2/2，H2S 6/4，Xior 3/2。
- 学生专属筛选 5 条；支持监测筛选仅 OD South East 和 OC 两条。
- Amstel、OD Diemen、Brinktoren 列表进入正确详情；实际点击 Zuidas 地图标记进入同一右侧详情；页面没有 Leaflet popup。
- 未定位 Brinktoren 显示地址未知、即将开放、开放日期未知，不虚构点位。
- 输入租金上限 1300 后未知楼宇租金被排除；清除后恢复 18 条 / 15 个点。
- 相同数据定时刷新不重建标记；选择楼宇时右侧滚动到详情，自动刷新时不抢滚动位置。
- 最终页面恢复全平台、空价格条件。

浏览器测试针对本机静态预览，不冒充已连接 Chrome 的真实在售状态。没有重新登录 OD/OC、提交申请或启动新平台监测。

## 保留现有运行逻辑

以修改前 SHA-256 为基线核对：9 个已有 GIS 文件变更，新增 registry.js 和打包 GeoJSON；46 个原文件不变，其中 44 个非 GIS 运行/资源文件全部保持不变。background、providers、parser、content、history、notification、dashboard、manifest 均未修改。

校验日志在 work/atlas-integration/final-tests.log；哈希核对在 runtime-integrity.json。无 Git 仓库，因此没有 commit/PR。独立 reviewer 调用因资源限额未完成，本轮采用本地代码核对、回归测试及浏览器交互验收，没有声称完成独立复审。

## 未进行的验证

没有启动或控制 QGIS GUI，也没有实际在 QGIS 中打开文件。已验证 GeoJSON 结构、坐标顺序、证据、字段和两份文件一致性；人工导入步骤见 qgis-quickstart.md。没有新增数据库、完整市场历史分析、公开站点、付款或抢房自动化。

## 数据限制

详见 atlas-sources.md：3 个未定位项目；全部楼宇租金区间及开闭日期未知；Xior 与两个未定位 H2S 项目的学生专属性未核实；部分位置只是官方门牌范围内的 BAG 参考点，非建筑中心。官方索引访问不等于实时库存核验。
