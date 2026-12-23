# 房型资料核验

在项目根目录使用 Node 22+。工具从 `data/processed/student_housing_buildings.json` 读取房型和链接，按项目的 provider registry 核对楼栋与官网域名。现有范围为 OurDomain South East、OurDomain Diemen、Student Experience Minervahaven、Xior Karspeldreef 和 Xior Naritaweg 的英文房型页，合计 19 个网址、29 个房型。

## 试跑

```sh
node tools/room-audit/cli.mjs --list
node --test tools/room-audit/audit.test.mjs
```

以上命令无需浏览器，不访问供应商。使用已有项目依赖中的 Playwright 和配套 Chromium，先在本机运行模拟网站测试。可用 `CHROMIUM_PATH` 指定已安装的 Chromium 可执行文件。

```sh
npx playwright install chromium
node --test tools/room-audit/browser.test.mjs
```

在允许自动访问的来源上按需运行。每次只执行一轮，不开启后台任务。

```sh
node tools/room-audit/cli.mjs --online --building domain-south-east
node tools/room-audit/cli.mjs --online --building all
```

可用楼栋 ID 包括 `domain-south-east`、`domain-diemen`、`se-minervahaven`、`xior-karspeldreef`、`xior-naritaweg`。同一网址读取一次。依次打开页面，相邻访问间隔至少 3 秒，遇到访问错误、跳转、验证码或限流会暂停该域名本轮后续抓取。浏览器使用临时会话，只读取网页可见文字。依赖第三方脚本、折叠说明、动态加载、页面改版或其他语言都可能导致字段缺失。请用原链接核对。

## 使用已有快照

将公开房型页的英文可见文字按原来的换行保存为 UTF-8 JSON 数组，网址须与 `--list` 完全匹配。下面是人工构造的格式示例，价格不代表实际房租。请勿输入个人或登录信息。

```json
[
  {
    "url": "https://www.thisisourdomain.nl/amsterdam-south-east-apartments/standard-studio",
    "text": "Standard Studio\nBase Rent From\n€ 800,00\np/m\nService Charges\n€ 95\nSize\n21-23 m²\nSuitable for\n1 person"
  }
]
```

将文件存为 `work/pages.json`，运行 `node tools/room-audit/cli.mjs --snapshots work/pages.json --building domain-south-east`。选定范围内未提供的来源会列为 `not_supplied`。重复或未知网址会报错。离线回放的 `observed_at` 保持为空，报告生成时间不能证明数据新鲜。

## 处理核验结果

每次运行都会在 `work/report/room-audit-*/` 新建独立目录。可在 Excel 中打开 `review.csv`，在 `review.json` 查看原始字段、对应证据片段与旧值。报告仅供内部复核，不提交网页正文，不更改数据源、历史、空房状态或通知。

1. 先按 `status` 筛选。`unreadable` 表示无法可靠匹配，`review` 表示出现差异或解析异常，`partial` 表示缺少部分重点字段，`matched` 表示已读取的可比较字段与名录相符。退出码 2 表示报告已生成但有不可读记录，1 表示运行失败。
2. 比对 `previous`、`facts` 和 `differences`。仅比较有新证据的值。租金单位为欧元/月，面积为 m²。`base` 是基础租金，`inclusive` 表示列明部分包含项目，`advertised` 是费用构成未确认的标价。单一起价的上限留空。服务费单列，不把押金或整栋预付费用混入房型租金。`occupancy` 保留成人与儿童限制。空值不能覆盖旧数据。
3. `allowance` 记录官网房补表述。`provider_excludes` 表示官网明确排除，`provider_indicates_possible` 表示官网列为可能，`unknown` 表示证据不足或矛盾。请核对具体租约及[税务局住房类型要求](https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/voor-welke-woningen-huurtoeslag)和[个人条件](https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/kan-ik-huurtoeslag-krijgen)。模块不计算个人资格或补贴金额。
4. 确认官网房型名称、日期、证据和费用口径后，再按项目现有变更流程更新名录。房型起租价不能证明有可订房间。对外发布数据前另行核查来源许可。
