# AHI 本机扩展 1.5.0

## 第一次使用

1. 使用桌面 Chromium。取得 AHI 1.5.0 ZIP 后解压到长期保留的目录。新版网站构建的房源页和监测页提供同一下载包。线上网站须另行发布才会更新。本版本没有上架扩展商店。
2. 打开 `chrome://extensions`，开启开发者模式，点“加载已解压的扩展程序”，选择直接包含 `manifest.json` 的目录。固定扩展图标。已有用户请保留同一浏览器配置和加载目录，先导出历史并在关闭 Chromium 后备份目录，再原位更新并重新加载。核对新增的 Canvas 官网访问权限和网页请求状态权限。
3. 打开扩展，选择语言和公寓，点“启动监测”。首次安装默认空选。首次可以只选 OurDomain South East。切换目标前先停止。请保留专用后台标签页。监测控制台可以调整 1、2、5 分钟间隔和声音，按已识别的房型筛选浏览器提醒，并发送本机测试通知。未显示通知时检查 Chromium 与操作系统通知权限和专注模式。
4. 从扩展点击“打开本机房源”，查看实时状态、检查时间、官网链接和历史。公共网页只显示独立的共享 V0。共享数据断开不影响扩展本地运行。浏览器、电脑和网络需持续可用，睡眠或退出期间不补查。浏览器重新启动时沿用上次运行配置。只有停止才会取消轮询。
5. 遇到验证码或访问拒绝时，监测暂停。请核对官网访问条件，恢复正常访问后再从控制台手动重试。失败、过期、信息不完整均不得解释成无房。扩展不登录或提交申请。收到核实提示后自行打开官网查看最新情况。

## 本轮真实页面记录

2026-12-13，macOS 26.0.1 arm64，Playwright 有界面 Chromium 153.0.8010.12，独立临时配置，单目标依次启动和停止。下表采用 UTC。测试限制为只读，阻断非 GET/HEAD 请求，动态查询可能受影响。只记录页面和扩展当时的证据，不据此推断当前库存。监测样本没有导入公共数据。

| 目标 | 观察时间 UTC | 结果和边界 |
|---|---|---|
| OurDomain South East | 06:11:55 | 解析 10 个房型，未见明确可选房型。不能推断整栋楼无房 |
| OurDomain Diemen | 06:12:02 | 收到 HTTP 403，扩展暂停。未重试或绕过 |
| [Student Experience Minervahaven](https://studentexperience.com/studios?locationId=2&los=shortstay) | 06:17:06 | 4 张卡片。Signature studio 有明确的预订操作和正数余量，其他卡片仅有更多信息。修复后 Chromium 通知 API 记录 1 条核实提示，本机页面有 1 个对应链接。楼宇整体仍为部分可读 |
| Xior Karspeldreef | 06:11:23 | 3 个房型，余量未确认 |
| Xior Naritaweg | 06:11:48 | 4 个房型，余量未确认 |
| Xior Brinktoren | 06:19:50 | 原选择器已能读取 5 个房型。恢复为可选本机实验目标，余量未确认 |
| [Canvas Student Amsterdam Diemen](https://www.canvas-world.com/en/locations/netherlands/amsterdam/diemen) | 06:12:11 与 06:13:26 | 读到官网当时的暂无房源公告，定时刷新后仍有有效报告。未见可验证的具体单元。06:17:15 再验证本机状态展示 |
| The Social Hub Amsterdam City | 06:18:21 启动 | 公开页 HTTP 200 有查询文案，无已接入的库存适配器 |
| Holland2Stay Amsterdam | 06:18:31 启动 | 旧目录链接 HTTP 200，页面标题含 Codomo。品牌和库存关系待核对，保留静态资料 |

此前的 OurCampus 和 Campus Diemen Zuid 仍通过同一楼宇 ID `campus-diemen` 检索。Canvas 官网的三种房型简介、登记兴趣表单和模板链接都无法证明有房。可选的 `canvas-diemen` 只看公告，须同时见到明确开放文字和可见且符合来源规则的预订链接才提示核实。真实开放样式仍待采样，未识别的变化显示未知。该入口不生成房源或上下架事件。

## 数据边界及回归

- 原五个目标保留给旧配置。新安装需要显式勾选。原两栋专用构建仍限于 OurDomain。停止时只关闭仍在允许网址内的专用标签。权限监听只读取相应主页面的地址、标签和响应码来判断拒绝访问，不采集请求头、Cookie、表单或正文。
- 复用扩展定时器、原适配器、历史 reducer 和公开 V0 结构。Student Experience 部分页面核实提示只在本机生效，只有同一卡片同时具备有效来源身份、预订按钮、正数余量且符合个人筛选才发。实验 Xior 不发布已验证可租状态。核实提示不触发邮件。默认不启用本机导出。
- 历史在浏览器配置中，卸载或更换路径可能丢失关联。共享快照不备份个人历史。浏览器报告创建通知成功，也仍可能被系统静音。完整放房、售罄、再次放房的真实周期和长期稳定性待验证。
- 构建使用 Node 24 和现有项目依赖。依次运行 `node scripts/check.mjs`、`node --test tests/local-targets.test.mjs tests/student-experience.test.mjs tests/controller.test.mjs tests/atlas.test.mjs`、`node tests/legacy/background-tests.mjs`、`node scripts/build-edge.mjs`、`node tests/acceptance/local-extension.mjs`。产物位于 `work/website-dist/website/ahi-extension.zip`。最后一项使用有界面 Chromium 从本机网站下载、解压、加载，并用隔离样本检查历史与过期显示。它不访问真实来源。
