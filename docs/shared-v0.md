# 公共网站共享快照

原站使用 edge/wrangler.e1.toml，保留 FIXTURE_TELEMETRY，另绑定已有 housing-e2-snapshot 为 PUBLIC_SNAPSHOT。只有 GET /api/v0 读取 v0。未绑定、缺键、读取错误或校验失败返回 503，保留静态名录。/api/monitoring 是独立测试遥测，不代表真实采集。禁止从旧 scheduled 或 fixture 发布器写同一个键。

私人 Mac 图形会话运行原 Chromium 扩展的 South East 专用构建。仅 127.0.0.1:8766 接收，校验扩展身份。发布端将导出与扩展即时 V0 对照，只投影匹配目录的房型。公开结果不包含单元明细、个人历史和动态申请 URL。公众无需安装扩展。历史保存在专用 profile。不要上传 ~/.ahi-shared-southeast 或将 Wrangler 凭据写入扩展。

## 单次运行

使用已安装项目依赖的 Node 24、Playwright Chromium、已有 Wrangler 4 登录与现有免费资源。确认接电、端口空闲、无人向这个键写入、来源可正常访问。首次运行在仓库根执行以下命令，环境变量须指向 Wrangler 包内的 bin/wrangler.js 绝对路径。

    node deploy/cloud-computer/mac-shared.mjs start-72h
    node deploy/cloud-computer/mac-shared.mjs status
    curl -fsS https://amsterdam-housing-intelligence.housing-watch.workers.dev/api/v0
    node deploy/cloud-computer/mac-shared.mjs stop

start-72h 仅在目录不存在时启动。launchctl 当前登录会话单次运行，最长 72 小时，无开机自启或防休眠。拔电、浏览器退出、访问受限或暂停即停，不自动重试 403。遇到拒绝保留目录和日志，停止该来源，待来源允许正常访问再安排后续检查。不要删除状态来重复访问。status 的 checkedAt 是进程记录时间，lastSuccess 是来源成功毫秒时间，exportedAt 和 publishedAt 分别表示本机接收与 KV 写入；published.jsonl 仅记录成功发布。KV 传播可能延迟。

每 120 秒普通发布至多一次，每 UTC 日最多 800 次写尝试（包括撤回），共享账户还需核对其他用量。失败或已知可租失效时尝试撤回之前的开放状态。断电或撤回失败由 Worker 和网站按原观测五分钟过期保护。HTTP 200 仅代表可读，过期数据不能作当前库存，房型数也不是套数。

## 更新与回退

运行 node --test tests/public-snapshot.test.mjs 和 node scripts/build-edge.mjs，核对 _headers 与下载包哈希。使用上述配置和 Wrangler versions upload --keep-vars，核对原有绑定和当前部署版本后再 versions deploy。回退时先 stop，确认状态，再将原 Worker 版本恢复到 100%，不清空 KV 或历史。旧版本缺少绑定时将恢复 503 降级。

2026-12-13 两轮 South East 真实导出成功后第三轮返回 403，已停。Diemen 主页面可读，先前 units 请求 403。主页面按钮含 MoveInDate、t 等动态字段，现有 onclick 路径只取数字楼宇与房型 ID。差异尚不足以确定拒绝原因，不拼接或重放动态参数。
