# PartyLive —— 聚会实时互动系统

一个用于线下聚会现场的「本地局域网」实时互动系统。

两大核心功能：
1. **内容展示**：在大屏（投影/电视）上展示指定内容（图片、游戏画面等）。
2. **实时答题积分系统**：大屏出题，观众用手机扫码作答，主持人手机端控制节奏，系统自动统计积分并展示排行榜。

详细规划见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) 与 [`docs/DATA-MODEL.md`](docs/DATA-MODEL.md)。

## 三个端

| 端 | 使用者 | 设备 | 职责 |
|---|---|---|---|
| **大屏端** screen | 全场观众（被动看） | 投影仪 / 电视，浏览器全屏 | 展示二维码、题目、倒计时、参与人数动画、排行榜 |
| **观众端** audience | 现场观众 | 手机浏览器 | 扫码注册、答题（选择题/填空题）、查看个人成绩 |
| **主持人端** admin | 主持人（无需专职播控） | 手机浏览器 | 选题、开始/结束作答、结算、查看谁已作答 |

## 部署方式

纯 Web 系统，**本地局域网部署**，现场不依赖外网：
- 一台电脑（或 Mac mini / NAS）作为 Server，运行 Node.js 服务；
- 现场所有设备（投影电脑、手机）连接同一 Wi-Fi 路由器；
- 大屏端浏览器打开 `http://<server-ip>:端口/screen`；
- 观众扫码打开的二维码指向 `http://<server-ip>:端口/play?...`；
- 主持人打开 `http://<server-ip>:端口/admin`。

## 技术栈（建议）

- 后端：Node.js + Express + Socket.IO（实时广播）+ SQLite（better-sqlite3，单文件数据库，断电不丢数据）
- 前端：Vue 3 + Vite，三个独立的轻量 SPA（screen / audience / admin），共用一套 UI 组件（大按钮风格）
- 二维码：`qrcode` 库服务端动态生成
- 局域网发现：可选 Bonjour/mDNS，让手机扫码即可访问（避免输 IP）

## 目录结构

```
PartyLive/
├── docs/                 # 规划与设计文档
├── server/               # Node.js + Socket.IO 后端
│   └── src/
│       ├── routes/       # REST 接口（活动/题目管理、二维码生成）
│       ├── sockets/      # Socket.IO 事件处理（实时广播）
│       └── db/           # SQLite 封装与数据模型
├── client-screen/        # 大屏展示端（Vue3 + Vite）
├── client-audience/      # 观众答题端（Vue3 + Vite，适配手机）
└── client-admin/         # 主持人控制端（Vue3 + Vite，适配手机）
```

## 当前状态

**规划阶段**：本仓库目前只包含架构文档与项目骨架，尚未实现具体业务代码。
