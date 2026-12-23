# Amsterdam Housing Intelligence · V1.0

[Open the website](https://amsterdam-housing-intelligence.housing-watch.workers.dev/) · [Download the extension](https://amsterdam-housing-intelligence.housing-watch.workers.dev/website/ahi-extension.zip)

## LinkedIn project description

I built Amsterdam Housing Intelligence to help students compare housing in Amsterdam. The trilingual website maps public housing information and links to official providers. Its optional browser extension runs on the student's computer, checks selected buildings, and distinguishes room-level observations from partial results and access restrictions.

## 使用方式

1. 无需账号即可查看名录和地图。租金为资料记录，实际租金及可租状态以官网为准。
2. 在桌面 Chrome 或 Chromium 下载 ZIP，解压并保存至固定位置。在地址栏输入 `chrome://extensions`，打开开发者模式，选择「加载已解压的扩展程序」，选中直接包含 manifest.json 的目录。项目未上架扩展商店。只安装来自可信地址并经过核对的包。
3. 在同一浏览器配置中打开扩展，选择公寓，点击启动并连接 AHI。保持浏览器运行、电脑唤醒、专用页面开启。允许系统通知后才能看见桌面提醒。访问受限时请到官网检查，不要持续重试。
4. 网站只展示本机检查摘要。可在扩展中关闭网站显示，或停止监测。若曾关闭网站显示，请手动开启。在原站刷新一次可重新连接。1.4.4 仅支持原本机桥接，如需公网联动请使用新版。升级前导出历史并备份旧代码，停止旧版监测，避免两个版本重复运行。
5. 最近成功时间来自公寓检查，按阿姆斯特丹时间显示。最近尝试失败时保留之前的成功时间。没有对应编号的房型不会继承整栋楼的结果。休眠期间无检查，过期或验证暂停均表示库存未知。历史按阿姆斯特丹自然日清理，保留跨日去重和变化判断所需状态。

## 数据边界

| 来源 | 可识别范围 | 限制 |
| --- | --- | --- |
| OurDomain South East、Diemen | 房型页面和对应官网入口 | 无法读取详情时不能确认单元 |
| Student Experience Minervahaven | 房型、租期或部分线索 | 部分结果需官网复核 |
| Xior Karspeldreef、Naritaweg、Brinktoren | 实验性页面检查 | 可能要求人工验证。Brinktoren 无核实坐标 |
| Canvas Diemen | 官网公告 | 不提供单元库存。与 OurDomain Diemen 共用接待坐标 |

| Student Experience Amstel、NDSM、Zuidas | 各楼页面的定向公告 | 全荷兰入口不能证明某栋有房。[Zuidas 关闭公告](https://studentexperience.com/amsterdam-zuidas-closing-2027) |
| The Social Hub City、West | 学生住宿页面 | 不把邻楼推荐作为有房证据 |
| Codomo（原 Holland2Stay）7EVEN、Europahuis、Java Eiland、Sloten、Twin、WFC Lofts | [官网](https://codomo.eu/homes/nl/en)楼宇计数增加提醒 | 合用一页，Twin 合并 1 和 3。零计数不确认售罄 |

18 栋均可选择，默认七栋。另十一栋需停止后勾选。楼宇公告不参与单元历史或房型可租推断。房型面积为静态资料，按官网复核。仅监测计数无法发现总量相同的换房。

公共站点不依赖共享 V0 或测试遥测。可选的自托管接口及使用条件见 [历史部署资料](shared-v0.md)。云端运行与费用由使用者负责。不要将个人资料、浏览器配置、调试端口或接收器对公网开放。

## 发布验证和回滚

使用 Node 24、Playwright Chromium 和 unzip。先运行 `node scripts/check.mjs`、`node tests/website-browser.mjs`，再运行 `node scripts/build-edge.mjs`。通用网站测试会重建临时目录，发布前务必重新构建正式包。检查生成的 index.html 带有 data-device-site，config.json 无共享端点，下载包版本与站点一致。

若本机 4187 尚未提供预览，运行 `node scripts/preview.mjs`。依次运行 `node tests/device-site-browser.mjs`、`node tests/download-browser.mjs` 和 `node tests/site-link-browser.mjs`。后者使用隔离浏览器和测试状态。部署后运行 `node tests/device-site-browser.mjs --public` 比较线上 ZIP 与本次构建。

保留上线前的 Cloudflare Worker 版本号。若公网验证失败，在同一 Worker 的 Deployments 中选择原版本恢复全部流量，复核首页和安装包。回滚网页不会自动降级已安装的扩展。需要降级时停止监测，恢复原目录代码并重新加载。历史清理不可通过回滚代码撤销。
