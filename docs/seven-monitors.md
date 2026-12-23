# 1.5.3 七栋本地监测

独立封测 ZIP，尚未切换公共站下载包。保留原扩展路径、浏览器配置和历史。新安装只预选，不会自动访问官网。升级后停止监测、补选目标、再次启动。检查原有暂停原因，不因更新而重置 403。建议保持浏览器运行、系统唤醒，关闭监测请使用停止按钮。

| 公寓 | 可观测范围 | 2026-12-13 实际 Chromium 检查 |
| --- | --- | --- |
| OurDomain South East | 房型与官方单元入口 | 沿用此前的拒绝状态，未访问 |
| OurDomain Diemen | 房型与官方单元入口 | 沿用此前的详情请求拒绝状态，未访问 |
| Student Experience Minervahaven | 房型与租期广告 | 三次加载。四张卡片中一张同时有数量和预订入口，其余未确认。仅本地复核提示 |
| Xior Karspeldreef | 实验性房型和单元检查 | 一次加载，三个房型选项，验证组件可见 |
| Xior Naritaweg | 同上 | 一次加载，四个房型选项，验证组件可见 |
| Xior Brinktoren | 同上 | 一次加载，五个房型选项，验证组件可见 |
| Canvas Student Diemen | 楼宇公告，不提供单元级库存 | 三次加载均识别到暂无房源公告 |

真实页面检查使用专用 profile，预置两条既有暂停状态，分别在约 42、102、167 秒读取结果。以页面加载时间变化统计刷新，不把同页 DOM 更新计为另一轮。Xior 原先进入结构错误退避。针对这一发现，最终包将可见验证组件改为单栋暂停。只有用户主动恢复才重新检查，不自动处理验证。此项修正用离线 Chromium 验收，不重复访问受限页面。暂停或退避的目标在手动检查记录的 skipped 中可见，完成一轮不等于全栋成功。

## 复现

在仓库根目录使用 Node 24、项目依赖、Playwright Chromium、图形会话和 unzip。运行以下命令。

    node scripts/check.mjs
    node --test --test-concurrency=1 tests/{integration,student-experience,xior,controller,local-targets,monitor-scope,mac-trial,alpha02,live-accuracy,od-discovery,public-snapshot,website,data-contract-v0,v0-consumer,validation-integration}.test.mjs
    node tests/legacy/background-tests.mjs
    node tests/parser-regression.mjs
    node tests/seven-browser.mjs

最后一项打包并加载真实扩展，禁网、拦截固定样本、使用一次性 profile。为拦截首次导航，预先创建测试标签页并将其 ID 写入该临时配置。首次加载后由正常一分钟定时任务执行两次刷新，每栋每轮检查成功时间必须晚于本轮文档请求。再向 Brinktoren 样本插入验证提示并移除，检查暂停保持、手动检查跳过该栋、其余六栋重新加载和成功时间更新。未启用导出。样本不作为来源有效性、可租性或持续运行的证据。

## 公共网站边界

不扩大 Worker 或 KV 的数据范围。按不同来源分别核实真实连续观测、有效性、重复提示和停止过期。确认正向信号和失效行为前，不把实验房型、广告提示或公告作为可租库存发布。历史继续留在扩展。
