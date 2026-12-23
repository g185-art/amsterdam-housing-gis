# 房型目录与核查流程

本次整合沿用 Ke 的 ec13d06 房型目录和 72f8606 五楼盘核查工具。保留原有 29 个房型 ID，现有 18 栋楼、81 种房型。监测范围不变。地图读取打包的 GeoJSON。独立网站、在线数据叠加和定时任务尚未接入 main。

## 价格与申请资料

- 51 个房型有公开租金。Minervahaven 6 种为含列明费用的起价，NDSM 17 种不含服务费且生效日待核实，其余 28 种为广告起价。楼栋额外费用只供参考。Karspeldreef 的分项与总数冲突，须向房东确认。
- Amstel 和 Zuidas 10 种需新版价目表。Codomo 14 种和 Canvas 3 种缺可比月租。Social Hub West 3 种需按住宿条件询价。Social Hub City 未核实学生房型。
- 20 种入住人数、3 种面积与 80 种合同期限仍缺证据。申请条件参照楼栋资格和官网。押金须区分预付款、预约费与可退保证金。单份历史合同不能代替当前房型条款。
- 房东房补说明只覆盖 13 种。其余保留未知。个人资格请看[税务局规则](https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/voor-welke-woningen-huurtoeslag)。

## 离线验收

```sh
npm test
python3 -m unittest discover -s tests
python3 -m catalog_refresh.refresh --plan
node tools/room-audit/cli.mjs --list
CHROMIUM_PATH=/usr/bin/chromium node --test tools/room-audit/*.test.mjs
```

浏览器路径按本机调整。五楼盘工具仅供独立复查。主采集器默认没有获准来源。运行 python3 -m catalog_refresh.refresh 会在 work/catalog-refresh 生成本地报告，不会默认发布。来源规则示例见 catalog_refresh/policy.example.json。逐网址核实访问及再发布范围后，先关闭发布试跑七天，记录失败、冲突和覆盖变化。按来源设置间隔，同一字段至少两次一致后再审阅。未配置定时器、独立 KV 和消费接口时，网页不会自动更新。

[原始资料审计](catalog-facts-audit-2026-12-22.md)记录开发分支的范围和证据。

## 2026-12-23 月租与费用核查

- [Amstel 楼栋](https://studentexperience.com/locations/5/amsterdam-amstel) €674 起，预付服务费 €160。[Zuidas 楼栋](https://studentexperience.com/locations/3/amsterdam-zuidas) €628 起，预付服务费 €165。均不含市政税和洗烘费。押金 €1,120 和管理费 €25 在首付时另计，未计入月支出。服务费可能年度结算。Zuidas 公告于 2027-06-30 永久关闭，2026-02-18 前签订的校园合同另有规定。
- [Amstel 价目表](https://studentexperience.com/studios-amstel) 和 [Zuidas 价目表](https://studentexperience.com/studios-zuidas) 仅标明自 2025-03-01 生效，且提示可年度调整。10 种房型用 reference_rent 记录历史裸租，不参加现价筛选。楼栋起租价来自楼栋详情页，不能代替具体房型报价。
- [Canvas Diemen](https://www.canvas-world.com/en/locations/netherlands/amsterdam/diemen) 的 3 种房型需询价。页面说明每套均含高速网络，其他费用待核实。[Social Hub West](https://www.thesocialhub.co/amsterdam-west/student-stay/) 的 3 种按入住日期和房型报价，已含水电、Wi-Fi 和定期清洁。
- [Codomo](https://codomo.eu/homes/nl/en/amsterdam) 的 7even、Europahuis、Twin 1、WFC Lofts、Java 和 Sloten 逐楼介绍页未列出 14 种房型的可比月租和服务费。具体链接保存在各房型 source_url。
- price_checked_at 只记录此次价格资料巡查日期。price_status 区分 dated_tariff、enquiry、stay_quote 和 unit_quote。未知费用保留 null。
