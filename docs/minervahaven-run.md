# Minervahaven 私有持续观测

仅用于有图形登录会话的 macOS、项目 Node 24 和已有 Playwright Chromium。不要用个人浏览器配置，也不要再从其他扩展实例监测同一目标。无需 Cloudflare、数据库或邮件密钥。

在功能分支仓库根目录执行以下命令。首次 start 构建一个独立的单来源扩展，后续复用原 profile 和原扩展目录。verify 核验安装范围。status 仅查看本机记录。

    node deploy/cloud-computer/minervahaven.mjs start
    node deploy/cloud-computer/minervahaven.mjs verify
    node deploy/cloud-computer/minervahaven.mjs status

专用窗口保持打开，可最小化。接电、联网、Mac 保持唤醒，休眠或注销期间不能补采。进程由当前 GUI 登录会话的 launchctl 管理，未设置开机登录、防休眠或付费资源。关闭整个浏览器或系统重启后需重新登录并执行 start。正常停止使用以下命令，等状态变成 stopped 再启动。

    node deploy/cloud-computer/minervahaven.mjs stop

运行时仅复用原扩展的调度、解析和浏览器通知。默认每 120 秒刷新，关闭声音。浏览器通知需系统允许。专用环境限制文档导航，只用于查看列表；通知中的详情链接可能被拦截。需要核对时请自行打开 [Minervahaven 官方列表](https://studentexperience.com/studios?locationId=2&los=shortstay)。从列表看见预订提示不能确认单元仍可租。

- 单独关闭监测标签页后，专用进程等待至少 15 秒，两次核验确为 closed、无访问拒绝才恢复。30 分钟内最多自动恢复一次。若需停止请用 stop，勿靠关标签页。
- 403、验证码、跳转或其他暂停不会被自动解除。不要用重启规避。
- 本地目录 ~/.ahi-minervahaven 包含私有 profile、安装副本、status.json 和 observations.jsonl。运行时每 5 秒记录状态变化，按页面加载、错误和信号变化追加日志。16 MiB 轮换，保留上一份。不要将目录或原始日志上传。停止后备份整个目录。升级前备份，恢复时保持扩展路径不变；start 不会自动更新安装副本。
- heartbeatExpired 为真说明进程记录已中断。load 是文档时间，check 是最后检查，complete 是整页最近成功时间。partial 只代表存在未确认卡片。首次 previous=null 是基线。只有同一房型和租期有明确的 available → unavailable → available 证据，才能判断售罄后重新开放。缺行、未知、断线和检查间隔一律不算。
- lastNotice 或 lastNoticeAttempt 是尝试时间。permission、active、noticeError 和 reviewed 分开反映授权、当前通知、错误及复核去重记录。active 为零不能证明先前发送失败。首次启动旧版日志的 active 可能包含故障通知，不能作为新房源提示次数。
- 不会发布 V0 或更新网站。只有在可信来源实际观测到变化并完成提醒验证后，才考虑共享接入。
