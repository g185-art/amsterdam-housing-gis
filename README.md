# Amsterdam Housing Intelligence (AHI)

[Explore the website](https://amsterdam-housing-intelligence.housing-watch.workers.dev/) · [Portfolio walkthrough](docs/academic-release.md) · [Team](docs/team-contributions.md) · [中文使用说明](#在自己的电脑上监测)

Students looking for a room in Amsterdam often have to compare a monthly rent on one site with a location on another, then keep checking both for updates. AHI brings **18 residences** into one searchable map and directory in English, Simplified Chinese and Dutch. Students can compare indicative rents, inspect room types and follow official provider links to check eligibility and apply.

![Directory and GIS map in the local academic build](screenshots/homepage.png)

The site works without an account. The optional Chromium extension uses provider-specific parsers, a local history store and browser notifications. It distinguishes room listings from announcements and keeps failed or stale checks separate from confirmed availability. The directory contains 17 mapped locations and one entry without a verified point. The map does not guarantee a vacancy.

**Independent student project.** Free to use. No affiliation with providers, universities or Amsterdam city government. Original AHI code is source-available under [PolyForm Noncommercial 1.0.0](LICENSE). Third-party assets and data have separate terms. See [NOTICE](NOTICE), [privacy](docs/privacy-policy.md), [disclaimer](docs/disclaimer.md) and [limitations](docs/limitations.md).

## Try the academic build

Use Node.js 22.15+ or 24 and pnpm 10.17.1. Run from the repository root.

```sh
pnpm install --frozen-lockfile --ignore-scripts
node scripts/build-edge.mjs --portfolio
node scripts/preview.mjs
```

Open [localhost](http://127.0.0.1:4187/) and compare buildings. Use **••• → Independent student project** to read the notice. This build omits the extension download and local status feed. No housing-provider account, database or API key is needed. Stop the preview with Ctrl+C.

| Contributor | Work represented in the project |
| --- | --- |
| Winston Guo | V0 data contract, extension integration, website connection and history retention |
| WAEt | Standalone website, desktop search, GIS interactions and pin tests |
| RainyKyx | Housing validation and catalog research, including separate branch work |

[Architecture](docs/architecture.md) · [Methodology](docs/data-methodology.md) · [Sources](docs/data-sources.md) · [Asset credits](docs/third-party-licenses.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## 使用与维护

当前由 Winston 独立维护。作品集版用于浏览和演示，不含真实采集。以下为常规版本和历史开发说明，仅在来源条款允许时使用监测功能。[版本说明](docs/ahi-v1-release.md) · [历史运行记录](docs/internal-alpha.md)

## 在自己的电脑上监测

从已构建网站的房源或监测页下载扩展 ZIP，解压到固定目录。打开 `chrome://extensions`，启用开发者模式，点击“加载已解压的扩展程序”，选择含 manifest.json 的文件夹。已安装的用户请保留原浏览器配置和原安装路径，先备份历史，再更新文件并重新加载。换路径、换配置或卸载可能导致旧记录不可见。

[1.5.0 安装说明及实站检查记录](docs/local-extension-1.5.md)。[1.5.3 七栋监测说明](docs/seven-monitors.md)。共可选 18 栋，新增的 11 栋只监测官网公告或楼宇线索。新安装预选七栋，升级保留原选择。若原先只选了部分公寓，请先停止，再勾选要增加的公寓。在扩展中确认选择并点击启动监测和网站连接按钮。停止后可以调整目标。启动后请保持浏览器运行、设备唤醒并联网。暂停或访问受限时不得把缺失数据解释成无房。电脑休眠期间无法补查。历史留在此扩展的本机存储中。新版公开站点只在同一浏览器配置中展示已授权的只读摘要。网页无法控制监测。

开发者通过 `node scripts/build-edge.mjs` 生成不依赖共享库存的网站和 `work/website-dist/website/ahi-extension.zip`。ZIP 只包含 scripts/extension-files.txt 列出的文件。新增运行时依赖后同步更新清单。运行本机预览后，用 `node tests/site-link-browser.mjs` 在独立 Chromium 配置中验证扩展联动。需要 Playwright Chromium 和 unzip，无需访问房源。公开发布前需单独部署构建产物。本仓库未发布 Chrome 应用商店版本。

## 独立网站前端

**Windows 用户：解压整个项目后，双击根目录的 `Start-Website.cmd`。它会自动进入项目目录并尝试打开浏览器，使用期间保持黑色窗口运行。** 需要 Node.js 22 或更新版本；如果提示端口占用，先关闭之前的网站窗口。

也可以运行 `npm run dev` 后，打开终端打印的根地址，进入新的住房网站。无需安装 Extension 即可浏览楼宇列表、地图和完整详情；实时监测与历史不可用时会明确提示。旧 GIS、监测和扩展页面仍保留。

网站支持 EN / 简体中文 / Nederlands、手机列表／地图切换，以及可直接打开和刷新的楼宇详情链接。静态房型资料不代表当前有房。打开新网站只读取 V0，不启动监测。

- `npm run build:website`：从现有 GIS / V0 数据生成目录，并输出静态部署目录 `work/website-dist/`。
- `npm run check:website`：检查静态目录是否与源数据一致。
- `npm run test:website:browser`：运行浏览器验收（需要 Playwright Chromium 或 `CHROMIUM_PATH`）。

实现边界、V0 字段缺口、测试及部署说明见 [网站开发与交付说明](docs/website-development.md)。本次代码提供可部署的静态产物，不代表已经发布公网网站或启用云端监测。

当前维护版：**房源监测为主，GIS 与历史分析提供支持**。[本次审计、架构变更与限制](docs/maintenance-audit.md)。

- 原有 **5 个楼盘 / 3 个平台** 可单独勾选：OD South East、OD Diemen、SE Minervahaven、Xior Karspeldreef 和 Naritaweg。Xior 标记实验性；有房响应尚待实站验证。
- Brinktoren 恢复本机可选实验监测。Canvas Student Diemen 可单独监测官网公告，保留 OurCampus 历史，不据公告推算可租单元。
- 18 条楼宇记录、15 个已定位参考点、3 条未定位记录均保留。地图名录不代表实时空房。
- 首页显示真实监测状态和官方入口；不收集申请资料，不自动登录或提交申请。
- EN / 简体中文 / Nederlands 可切换并记忆。Email / WhatsApp 接口已建立，尚未配置实际发送服务。
- 产品能力统一由 `outputs/Amsterdam-Housing-Watch/providers/registry.js` 驱动；新改动遵循 [维护 Skill](skills/housing-platform-maintainer/SKILL.md)。

```sh
python3 scripts/export_student_housing.py
python3 scripts/export_student_housing.py --check
node scripts/test.mjs
node scripts/serve-gis.mjs
```

Python 3.10+（标准库），Node 22+。预览地址 http://127.0.0.1:8765/dashboard.html 使用同一份页面，仅显示静态名录或导入历史。实时数据需要在 Chrome 中重新加载现有同路径扩展，然后从扩展图标打开监测首页。QGIS 不参与网页或监测运行。

导出脚本自动生成与 QGIS 文件字节一致的扩展打包副本；不要手工编辑 outputs/Amsterdam-Housing-Watch/gis/exports。几何采用 EPSG:4326 / WGS84，顺序 [longitude, latitude]。房型数不等于可租公寓套数。楼宇、房型和各项资料的核验日期分别记录。详见[房型目录与核查流程](docs/catalog-main.md)。

## 原监测器与历史基础


本地 Chrome 扩展：OD / SE Minervahaven / Xior 指定项目房型监测、统一模型和历史观察。OC 已退出主动调度，旧数据仍可读取。不自动提交租房申请。

## 运行入口

加载 `outputs/Amsterdam-Housing-Watch/` 中的已解压扩展，或更新现有同路径安装。在 Chrome 扩展管理页重新加载后，从扩展图标进入面板。**不要双击 dashboard.html**：监测和本地历史需要扩展 API。

无需服务器、API 密钥、构建、Docker 或运行时 npm 依赖。Chrome 必须运行，设备保持唤醒、联网；验证页面会暂停对应站点。通知设置保留；监测范围以 config.js 的 ACTIVE_SITES 为准。

面板新增“房源历史与导出”：展示已观察的房型、Provider/Building、价格、入住日期、首次/最近观察、变化事件和可选时段。缺失字段显示为空。监测停止、故障或记录过期时标记历史结果。

## 开发与测试

使用 Node.js 22 或更新版本、pnpm 10。开发依赖只有锁定的 `linkedom`，用于离线 HTML 测试，不打包进扩展。

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm check
```

也可以在依赖准备完成后运行 `node scripts/test.mjs`。完整测试统一在 `tests/`；`pnpm test` 现在也运行 Python GIS 测试及导出一致性检查（默认 python3，可用 GIS_PYTHON 指定解释器）；`work/` 中旧测试和旧采样仅作研究档案。测试脚本将工作目录固定到项目根目录。Chrome API 使用模拟，测试不登录、不提交申请、不触发真实付款。

当前工作环境已用本地缓存运行测试；一次依赖安装的远端供应链元数据校验因 DNS/网络不可用失败，不能把本次验证视为全新环境联网安装验收。

## 目录

```text
outputs/Amsterdam-Housing-Watch/   Chrome 可直接加载的运行代码（保留安装路径）
  providers/                     OD、Minervahaven、Xior 适配器，OC 历史兼容及 RentCafe 工具
  model/listing.js                统一字段、金额解析、结构校验
  history/                       纯变化计算、事件、存储仓库、接入服务
  notifications/                 浏览器通道、事件服务、Email / WhatsApp 接口
  monitoring/status.js           真实运行状态投影
  i18n/                          三语言字典与偏好
  background.js                  原有 Chrome 调度、消息验证和薄接入层
  content.js / parser.js         内容脚本、兼容门面
  dashboard.* / history*         原监测面板和历史查询／导出
  assist.js / profile*            旧资料兼容代码；采集与登录功能已停用
tests/                           回归、数据模型、历史、集成和页面测试
scripts/                         统一测试和文件完整性检查
docs/                            审计、架构、迁移、验证记录
work/                            旧研究记录与本地测试缓存
```

## 数据边界

- **目前是 floorplan，不是 unit。** `unit_id` 留空，不虚构房号、坐标、面积或可租日期。
- OD 使用页面房型 ID；OC 暂用规范化房型名作为身份，名称改变时无法保证关联为同一房型。
- 历史采集全部识别到的房型；提醒针对当前有效的监测目标；未识别状态不算确认有房。
- 历史来自新版本首次采样，不从旧通知日志推算过去的上架时间。
- `LISTING_REMOVED` 表示明确观察到不可用，不代表租约已签订。无法计算真实“被抢走”的耗时。
- 不因某一行缺失或验证码页面生成下架事件。未知状态不重置最后确认状态。
- 原有 `housingWatchV1` 与租客资料保留；新历史在独立 `housingHistoryV1:<provider>` 中。历史和导出不包含租客信息。
- 每个平台历史值上限 2 MB，连续相同观察压缩为区间；不自动清理。达到上限时告警、保留旧记录，监测和提醒继续。导出本身不会腾出容量，需要后续迁移存储。

## 配置与部署边界

平台 URL、目标房型、DOM 选择器在各自 Adapter。监测间隔、声音、OC 模式沿用扩展本地设置。没有服务端，所以不添加无用途的 `.env` 或 Docker。服务端引入后再用环境变量管理数据库、通知凭证和数据源授权，秘密不得进入扩展包。

第一阶段完成后先观察真实官网运行情况，再决定服务端历史、PostGIS 或新 Provider。完整计划见 [架构与数据契约](docs/architecture.md)、[仓库审计与迁移计划](docs/audit-and-migration.md)、[升级与回滚](docs/upgrade.md)、[验证记录](docs/verification.md)。

本次五栋楼的实站证据、29 种房型、缺失字段、监测层级及复现步骤见 [live monitoring coverage](docs/live-monitoring-coverage.md)。实站抓取快照不等于持续在线监测；Xior 有房分支仍待实站验证。

云端迁移准备（未部署）：参见 [cloud architecture](docs/cloud-architecture.md)。API、常驻 Worker 和 PostgreSQL 可通过根目录 compose.yaml 启动；Chrome 扩展保留为本地调试/备份工具。当前官方数据访问限制与验证边界见文档。

### Consumer data contract

See [Housing Data Contract V0](docs/data-contract-v0.md) for the five frozen
consumer entities, identity rules, machine-readable definitions and migration
register. V0 is frozen for one retained local history stream. Use `model/v0-client.js`
and its read-only `readV0()` interface; see [Wang’s handoff](docs/wang-v0-handoff.md).
Do not infer new frontend data structures from provider or monitor internals.

### Local website connected to Chrome monitoring

Run `npm run dev` (or `./dev`) and open `http://127.0.0.1:8765/gis.html`
**in the Chrome profile with this project's extension installed**. After updating
extension files, reload the extension at `chrome://extensions`, then refresh the
website. Opening GIS or dashboard connects to the extension and starts the existing
monitor; repeated reads do not create another polling loop. The dashboard can stop
monitoring. Opening a new GIS/dashboard page starts it again.

Codex's embedded browser, other browser profiles and other ports cannot access this
Chrome extension. The server only serves frontend assets; Chrome and the computer
must stay running, awake and online for monitoring. Provider errors remain visible.

The localhost bridge accepts only top-level pages at `http://127.0.0.1:8765/`,
`/gis.html` and `/dashboard.html`. It exposes housing state/GIS plus start, stop and
retry operations; applicant profiles, credentials and arbitrary extension commands
are not exposed. History import/export and extension-only settings continue to use
the existing extension pages. Serve only trusted project files on this local origin.
