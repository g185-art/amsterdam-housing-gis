# AHI 学生测试版 1.5.1

沿用 1.5.0 的监测引擎，在原公开测试站提供无账户下载。代码只涉及静态前端、扩展与回归测试。

1. 用 tests/legacy/background-tests.mjs 验证主页面和单元请求的拒绝、暂停隔离和单独恢复。background.js 仅保留阶段、时间和状态码作为拒绝诊断。不得重试受限目标或把失败解释成无房。
2. 通过监测控制器为弹窗和控制台提供状态。首次使用只需选楼和启动。保留历史与 V0 结构。
3. 在 website/app.js、site.css 和 messages.js 提供楼宇目录、地图、下载和三语言安装说明。运行 node scripts/build-edge.mjs 和 node tests/acceptance/local-extension.mjs，验证下载包、独立 Chromium 加载以及窄屏布局。
4. 复核分支与线上 Worker 内容和绑定，保留旧版本回滚入口。仅在运行代码和配置保持一致时切换静态资源。验证原地址和下载摘要，保持 API 行为不变。
