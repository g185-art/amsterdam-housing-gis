# AHI 房源监测验收记录

2026-12-23，时间为 UTC。代码基线 7a95e81。只读检查与隔离数据库试跑，未向生产环境写入，未发送通知。

## 结果

| 目标 | 本次采集结果 | 解释 |
|---|---|---|
| OurDomain South East | 10 条，0 条可用 | 两轮定时检查均为 healthy_no_availability |
| OurDomain Diemen | 9 条，5 条可用信号 | 两轮均为 healthy_available。房型与单元可能重叠，不能按 5 套计数 |
| SE Minervahaven | 4 条，1 条广告有可用信号，3 条未知 | 其余三条显示 More info。整体 unverified，不计作三条无房 |
| Xior Karspeldreef | 3 个房型全部未知 | 官方页面 HTTP 200，未确认单元状态 |
| Xior Naritaweg | 4 个房型全部未知 | 官方页面 HTTP 200，未确认单元状态 |

HTTP 目标使用环境代理，浏览器使用独立临时配置及环境已提供的 CA。初次直连和浏览器证书均失败，上表为恢复正常连通后结果。没有跳过证书验证、验证码或登录。上述结果只反映采集时刻。

## 自动调度与数据保护

- main 的 cloud/worker.js 连接临时 PostgreSQL，启用两处 OurDomain 及 Student Experience。South East 两次落库时间为 04:00:41 和 04:01:43，Diemen 为 04:00:43 和 04:01:48。两处第二轮各新增 0 个事件。SE 04:00:40 首轮未核实，按代码进入三倍间隔，短测未覆盖第二轮。Xior 使用相同项目的浏览器采集器单次检查，未参加定时试跑。
- npm run test:cloud:postgres 通过重启去重、双 worker 锁、失败不等于零库存、价格日期和移除事件、API 路由检查。隔离试跑已停止。
- [公共站点](https://amsterdam-housing-intelligence.housing-watch.workers.dev/) 使用个人设备模式。网站配置 v0Endpoint 为 null。[共享快照](https://amsterdam-housing-intelligence.housing-watch.workers.dev/api/v0) 两次复查均仅含 South East，最后成功为 2026-12-13 07:15:45，已超过 300 秒有效期。此端点不是当前个人扩展运行证据。/api/monitoring 明确返回 fixture，不能用来证明真人房源监测成功。
- 网站扩展包为 1.5.6，71 个非 vendor JS 文件逐一匹配 53653c1，相关解析、调度、本机观测、提醒和历史测试 65 项通过。main 的扩展是 1.4.2，两者不可互相替代。
- 未接入用户本人浏览器、常驻服务器日志或生产数据库，不能确认个人扩展是否在线、实际提醒送达或 24 小时稳定性。没有把任何未知结果改成无房。

## 发布前检查

1. 确认发布分支。不要用 main 的旧扩展覆盖站点的 1.5.6。预算功能需单独接入网站构建。
2. 若继续使用共享快照，检查专用发布设备与最后一次写入。消费方必须核实时间戳。若仅保留个人模式，避免将旧快照用作健康指标。
3. 通过个人扩展的最近检查、成功时间、暂停原因核对实际设备。优先验证 Xior 的可见房型查询结果及 SE 详情，无法确认时保留未知。
