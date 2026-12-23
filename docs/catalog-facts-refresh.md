# AHI 房型资料自动更新引擎（Ke）

基线：`feature/extension-cloud-computer` / `53653c1d36ac127fee40946a977d2f63d6ace3a1`，在独立功能分支试验。原 V0、Extension、本机历史、公寓监测/空房判定、Cloudflare 现有 KV 不变。

## 目标

这是现有 AHI 网站的数据管道，不是第二个网站。房型资料包括官网公布的月租（须按提供商口径）、面积、人数、家具、独立厨卫、服务费，以及房东明确写出的房补提示。适用的资料会在官网获准检查、两次一致且获得相应公开再发布许可后自动叠加到现有房型卡片，显示字段级更新时间和官方来源。房屋资格缺证据时显示待核验；个人实际领取资格和金额须通过官方规则/试算，不能由房型价格直接决定。2026 起住房补贴资格不再由原最高租金限制决定，计算依据基础租金。[住房条件](https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/voor-welke-woningen-huurtoeslag) · [2026 变化](https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/huurtoeslag-verandert-vanaf-2026)。

## 取得、核对、显示

1. `python3 -m catalog_refresh.refresh --plan`：输出来自现有 canonical catalog 的 当前 canonical 的公开资料网址，包括 81 个已建房型和待识别的 Social Hub City 页面。不会联网。
2. `python3 -m catalog_refresh.refresh`：默认无已批准来源，生成本地覆盖报告和空快照，不访问任何网站。为已经确认自动访问和转发范围的精确 URL 提供 owner 审阅的本机策略（默认路径 `work/catalog-refresh/policy.json`，示例见 `catalog_refresh/policy.example.json`）。每项须经核验，不能将示例当作许可。

   单来源策略形状（仅示意，不是实际授权）：
   ```json
   {
     "publication_enabled": false,
     "sources": {
       "<来自 --plan 的官方资料网址>": {
         "automatic_access": false,
         "access_evidence": "",
         "minimum_interval_minutes": 360,
         "public_republication": false,
         "publication_evidence": "",
         "publish_fields": ["rent_min", "size_min_m2", "size_max_m2", "capacity"]
       }
     }
   }
   ```
3. 解析器：OurDomain 单房型精确标题/基础月租及服务费、已核对的租赁条件补充来源；Xior 与 Minervahaven 公共介绍页按精确房型标题分段；Student Experience Amstel/NDSM/Zuidas 价目表按房型编号识别；Canvas、Social Hub、Codomo 公开房型卡片。广告起价不解读为单元当前租金，明示超过一年旧价目表不自动更新租金。缺失、冲突、无法关联稳定房型 ID 的候选不会发布。新房型两次精确一致后进入独立待审阅队列，核对稳定的提供商 ID、口径和来源后加入 canonical；不分配虚构 provider ID。历史价格仅在当前价目表明确生效日期、范围和来源且两次一致后升级，保留旧历史证据。当前 Social Hub City 的学生住宿房型卡未显示；报告提供逐楼覆盖状态。已建房型不等于所有字段都已知，不能承诺全 18 栋的持续自动可读 coverage。
4. 同一字段同一来源需至少两次相隔策略最短周期的一致有效读取，默认建议 6 小时；最短周期 60 分钟。明确访问限制、验证码或结构不匹配停止该来源；临时网络超时或服务端故障按策略退避，下一次合规周期恢复尝试。缺失值不写为零、不作库存变动。发生变动或失败时保留上一次已核实值的原日期，直到新值完成两次一致核验或已核实值过期；禁止用新候选或历史值伪造新鲜度。自动检查不会绕过验证、登录或重试被暂停的来源。仅经人工重新核实后恢复策略/暂停记录。
5. 私有状态在 `work/catalog-refresh/state.json`；`report.json` 为覆盖、错误与待确认发现。原始证据不发到公网。对外 JSON `public-facts.json` 只含结构化字段和精确来源。它不是 V0，也不包含真实可租套数和用户信息。
6. 前端开启配置 `AHI_CATALOG_FACTS=1 node scripts/build-edge.mjs` 时启用同源 `/api/catalog-facts` 接口，每五分钟刷新；默认关。接口暂时失败时保留最近一次有效已核实快照，并标示当前无法刷新，不把旧版静态价伪装成新价；明确禁用的配置不继续使用缓存。字段过 30 天、时间无效、ID/来源不吻合、非法字段或冲突的值都不会覆盖原数据。房补无明确房东提示时仍显示待核验。

## 动态网页（可选浏览器渲染）

普通 HTTP 适用于能直接读取的官网 HTML。Canvas 等公开页面可能需要 JavaScript 显示房型卡片；另有 opt-in Playwright 模式，必须在来源策略里明确 `"transport":"browser"` 和真实已核对的 `ready_selector`。已安装 Python Playwright 和 Chromium 的主机才可运行。默认仅允许该详情 URL 和同源静态资源，不允许申请、登录、库存、未明确批准的 JSON API 或第三方资源；如某个公开房型资料页必须读取静态数据 API 或 CDN，逐一核实后填入 `public_api_urls`、`asset_origins`。拒绝跳转、验证码、异常响应及非 GET/HEAD 请求而停止。浏览器渲染模式目前只有离线路由/解析测试，没有持续真实运行验证。

## 可选的自动发布（目前未启用）

需维护者先核实自动访问和公开使用许可，单独创建并绑定新的 KV namespace `CATALOG_FACTS`，不要复用既有监测/遥测 KV。在 Worker toml 的独立部署配置增加 binding；当前分支没有配置真实 namespace 或密钥。启用站点配置、经独立验收后部署新分支。

`--publish` 必须在策略显式 `publication_enabled: true` 后，使用最小权限仅限该 namespace 的 Cloudflare token（环境变量 `AHI_CATALOG_CF_ACCOUNT`、`AHI_CATALOG_CF_NAMESPACE`、`AHI_CATALOG_CF_TOKEN`）。只 PUT 固定 key `catalog-facts-v1`，拒绝复用现有两个 KV。任何授权缺失均不发布。不在仓库提交 token、真实策略或观察结果。

待维护者批准以后，可在已有可信常开主机用 cron 每六小时触发一次（UTC 0、6、12、18 点）：

```sh
0 */6 * * * cd /path/to/review-checkout && python3 -m catalog_refresh.refresh --publish
```

源级刷新周期仍独立控制、单次进程有互斥锁。没有证据支持所有来源的分钟级采集，也不应把房型静态变化与现有实时库存监测混在一起。

## 验收

```sh
python3 -m unittest discover -s tests -p 'test_catalog_refresh.py' -v
node --test tests/catalog-facts.test.mjs tests/website.test.mjs
AHI_CATALOG_FACTS=1 node scripts/build-edge.mjs
python3 scripts/export_student_housing.py --check
```

模拟来源证明了两次观测后覆盖、间隔、缺失/冲突、暂停、独立发布审批以及网站读取失败保留最后一次有效数据等逻辑。没有启用持续真实采集、上传 KV 或部署，没有实测全平台兼容，不能将 fixture 结果作为供给数据或持续在线证据。需要独立技术审查及真实授权后分来源、分字段验收。原分支作为备份不变。

## 2026-12-22 官方资料补查

- [OurDomain South East 租赁条件](https://www.thisisourdomain.nl/amsterdam-south-east/criteria) 与 [服务费表](https://www.thisisourdomain.nl/amsterdam-south-east/service-charges)：Studio Suite 起租价 €1,111.39；保留原房型页面作为其他字段来源，不使用错误格式的数字猜测。
- [Student Experience Amstel](https://studentexperience.com/studios-amstel) 六种、[Zuidas](https://studentexperience.com/studios-zuidas) 四种房型：官网表标注 2025-03-01 生效，因此面积和房型已录入，但旧租金留空（不可当做当前价格）；[NDSM](https://studentexperience.com/studios-ndsm) 17 种，录入官网显示的基础租金范围与精确面积，未标明价格生效日期，容量未知。官方价目表房补年龄文案与 2026 规则不一致，未沿用为资格判断。
- [Xior Brinktoren](https://www.xiorstudenthousing.eu/netherlands/amsterdam/brinktoren-student-accommodation/) 五种房型和月租起价，月度预收费用 €283，家具及房补资格未确认，楼宇生命周期和坐标不改。
- [Social Hub West](https://www.thesocialhub.co/amsterdam-west/student-stay/) 三种学生房型，面积与独立卫浴/共享厨卫录入，Superior Double 的 capacity 与 sleeps 标签矛盾故留空，价格需个别报价。 [Social Hub City](https://www.thesocialhub.co/amsterdam-city/student-stay/) 直接浏览证实有楼宇级设施介绍，未显示明确房型卡；不拿酒店房型补学生房型。
- [Canvas Diemen](https://www.canvas-world.com/en/locations/netherlands/amsterdam/diemen) 直接浏览验证三种公开房型卡（Studio Standard Plus、1-Person Studio、2-Person Studio），公开面积分别为 21.05–28.5、26–39、41–55 m²，入住人数分别 1、1、2；固定价格未知。
- Codomo 六个楼宇共 14 种房型延续现有网站 2026-12-14 的静态记录：转入 canonical 以复用既有 ID 和来源，未把其原日期改为今天，也没有虚构价格。

合计 18 栋楼宇、17 栋具有房型资料、81 条稳定房型记录；51 条有来源所公布的租金字段，不代表签约报价。仅静态资料和自动资料更新，在此分支不读取、不改变任何空房监测结果。

## 采集器复查与修正 2026-12-22

见 [详细审计](catalog-facts-audit-2026-12-22.md)。33 个 Student Experience 房型补充独立 FAQ 入住人数来源、Minervahaven 广告价为含费月租并有房东明确房补排除说明、Xior 七种房型有房东房补提示。最新 catalog 81 房型，37 个来源。

## 2026-12-23 独立复验后的费用更新
见 [费用更新修复与正式运行验收清单](codex-service-fee-review-2026-12-23.md)。OurDomain 两种总费用标签、Xior 楼盘预付费、费用双边原子确认、连续字段漏抓诊断和楼盘费用汇总已加入本地回放验收。Xior 不明确对应房型的范围以楼盘级事实的形式显示，不视为房型租金报价。源级策略同时允许 service_cost_min 和 service_cost_max 才发布费用。
