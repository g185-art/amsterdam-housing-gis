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
