# Codex 独立核查后的房型目录修订
本提交只在 `feature/ke-room-catalog-review` 上，以 `ec13d06` 为基线；不修改 main、Winston 原版、Ke 原采集分支，未合并或部署生产。只调整公布的房型资料，空房及实时库存保持原样。

## 修订依据与结果
- **过期报价**： [NDSM 官网价格表](https://studentexperience.com/studios-ndsm) 标注 2025-02-01，[Amstel](https://studentexperience.com/studios-amstel) 与 [Zuidas](https://studentexperience.com/studios-zuidas) 标注 2025-03-01。27 条历史报价均按生效日期单独显示，不是当前月租；NDSM 的17条当前租金已清空。解析器识别 Prices from / Prices valid from；日期缺失、冲突、未来或超过365天不写入当前租金。
- **每月服务费**：[South East 费用表](https://www.thisisourdomain.nl/amsterdam-south-east/service-charges) 的10种类型、[Diemen 房型总览](https://www.thisisourdomain.nl/amsterdam-diemen/apartments-studios) 的6种类型分别录入单列费用范围及来源。原价仍保持基础起租价；实际合同、供暖或其他未计费用单独核实，不错误相加。
- **房补**：[South East](https://www.thisisourdomain.nl/amsterdam-south-east/criteria) 和 [Diemen](https://www.thisisourdomain.nl/amsterdam-diemen/criteria) 明确涉及个人收入及资产；Student Experience Amstel/NDSM/Zuidas 的 FAQ 明确限定超过12个月的 Standard Studio 合同。43 条补充有条件提示（不是个人一定可以领取）；原 7 条肯定性房东提示及6条明确排除保持。未知与条件说明分开。
- **人数**：Diemen 两类一居室的详情与[申请条件](https://www.thisisourdomain.nl/amsterdam-diemen/criteria)不一致；Loft 是否受相同限制待核。三个容量字段改为未知并展示原声明与冲突来源，自动刷新不得覆盖。South East 两类 2 Bedroom 标明最多2位成人加2名儿童。
- **采集修复**：Diemen Superior Studio 页在明确欧元、月租标签上下文下接受无 € 的金额；[Executive Studio](https://www.thisisourdomain.nl/amsterdam-diemen-apartments/executive-studio-diemen) 使用专属页面；Codomo Twin 的 Apartment 按明确卧室数映射稳定房型 ID，不推断最大入住人数；同一份费用表中两种 Executive Plus 通过家具配置区分。
- **自动刷新**：保留来源按字段区分、两次核对和默认关闭策略，另增加费用及条件说明对应的来源。未开启全平台自动采集或公共数据发布。

## 目录与验收
81种房型；34种保留公开现行报价或起价，27种显示历史参考，16种有单列服务费，43种新增条件说明（已有13种明确房补声明保留），3种入住资格冲突/待核。以来源核对日期为准，不代表实际签约价格或个人房补资格。

本机使用网站静态构建实际浏览器验证中文 South East 房型卡（例如 Standard Studio €498.20 起及 €173.62–173.83 费）、NDSM 历史价和 Diemen 人数冲突。未使用真实长期采集或公共部署。

`python -m unittest discover -s tests -p 'test_catalog_refresh.py' -v`、`node --test tests/catalog-facts.test.mjs tests/website.test.mjs`、GIS回归、静态导出与源代码检查。
