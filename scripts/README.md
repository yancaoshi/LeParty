# 常用本地脚本

在 macOS 的访达（Finder）中**直接双击**即可运行，无需记命令行：

| 脚本 | 作用 |
| --- | --- |
| `start-token-hud.command` | 启动（或平滑重启）Token HUD 实时直播看板（端口 `33339`） |
| `stop-token-hud.command` | 一键停止正在运行的看板服务 |

> 看板配置见 `tools/token-hud/config.json`；如需改用外部看板，设置环境变量 `XTOOL_HUD` 指向其 `server.mjs`。
