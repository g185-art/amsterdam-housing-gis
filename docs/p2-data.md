# 2026-12-23 楼盘位置与房型核验

本次只读取公开资料。坐标采用 WGS84，表内先纬度后经度。GeoJSON 导出仍为先经度后纬度。

|楼盘|官网项目地图标记|使用范围|
|---|---|---|
|[Java Eiland](https://codomo.eu/homes/nl/en/amsterdam/java)|52.377789, 4.934935|Sumatrakade 项目参考点|
|[Sloten](https://codomo.eu/homes/nl/en/amsterdam/sloten)|52.349787, 4.811583|Leuvenstraat 项目参考点|

两处均核对官网地图组件的项目名、经纬度与同页 “View on map” 坐标。证据摘录保存在 `data/raw/provider-evidence/h2s-*-map-2026-12-23.json`。两者均未核实楼栋入口、具体门牌及单元。此前 15 个 PDOK 点保持原样。

[Xior Brinktoren](https://www.xiorstudenthousing.eu/netherlands/amsterdam/brinktoren-student-accommodation/) 官网已显示合同从 2027-01-01 起，页面同时存在开售宣传和满租提示，均不足以判断具体单元可租。合同日期不能用于推断实际开业时间。未查到可核实的官方门牌或项目坐标，地图保留空值。

[The Social Hub Amsterdam City](https://www.thesocialhub.co/amsterdam-city/student-stay/) 的学生页确认全包式学生房、家具、私人卫浴和共享厨房。英文页面与德、法、西、意、葡语内容中未查到可核实的房型卡片。仅在楼盘资料记录全包式学生房。页面导向 West 的订房按钮以及同时含酒店图片的展示图集不能证明 City 学生房型或月价。当前仍为 81 个独立房型。

复核时运行 `python3 scripts/export_student_housing.py --check`、`python3 tests/test_gis_export.py` 和 `node scripts/build-website.mjs --check`。

## 费用与租金

- [NDSM 楼栋](https://studentexperience.com/locations/4/amsterdam-ndsm) 列出月租 €767 起、服务费约 €155、Eteck 供暖热水约 €75–90。因此目录的每月额外费用合计约 €230–245，预算起点约 €997。市政税和洗烘另计。这个楼栋起点不能用于推断具体房型价格或可租性。
- [英文价表](https://studentexperience.com/studios-ndsm) 和 [荷兰文价表](https://studentexperience.com/nl/studios-ndsm) 分别标注 “Prices from 01-02-2025” 和 “Prijzen geldig vanaf 01-02-2025”。依项目旧价表处理方式，将 17 条价格转入历史参考，扩展采集器的日期识别，防止两次重复读取把旧价当新价。
- [Amstel](https://studentexperience.com/studios-amstel) 及 [Zuidas](https://studentexperience.com/studios-zuidas) 的 10 条价格表仍注明 2025-03-01 起。保留楼栋起价与房型旧价分离。[Minervahaven](https://studentexperience.com/student-housing/amsterdam/minervahaven/) 页面可读到与目录相符的六档报价。
- [Karspeldreef](https://www.xiorstudenthousing.eu/netherlands/amsterdam/karspeldreef-student-accommodation/) 仍列出能源 €70、服务 €60、网络电视 €17.50、洗衣 €12.50、家具 €50–70，合计 €210–230，与同页总额 €310–330 存在 €100 差异。三个房型不自动合计。
- [Canvas](https://www.canvas-world.com/en/locations/netherlands/amsterdam/diemen) 页面返回的零值是占位数据。[Codomo](https://codomo.eu/homes/nl/en/amsterdam) 项目页未找到可对应房型的长期单价。[Social Hub West](https://www.thesocialhub.co/amsterdam-west/student-stay/) 仍需按租期报价。保留未知值。

81 个房型中 31 个可按现有字段估算，27 个仅有旧价，17 个缺有效房租，3 个按租期报价，3 个费用冲突。估算不含未公开费用。

## 监测回归复现

在项目根目录执行以下命令。浏览器测试使用独立临时配置，将网站请求映射至本地构建，禁止外部 DNS。设置 CHROMIUM_PATH 为支持加载扩展的 Chromium 可执行文件路径。

```sh
node --test tests/integration.test.mjs tests/site-summary.test.mjs tests/additional-pages.test.mjs
node scripts/build-edge.mjs
node tests/acceptance/monitor-bridge.mjs
```

第一步用虚拟时钟检验 4,320 个时间点、8 小时休眠、页面卡死、退避和恢复。最后一步在隔离浏览器中检验可租提示、过期、网络错误、恢复以及 Xior 降级。无需 AI 模型或持续开机。未运行 72 小时真实采集，未测试系统通知实际送达。
