# PartyLive —— 聚会实时互动系统

一个用于线下聚会现场的「本地局域网」实时互动系统。

## 核心功能

1. **内容展示**：大屏（投影/电视）展示指定内容（报名照片轮播、HTML5 互动小游戏等）。
2. **实时答题积分**：大屏出题，观众手机扫码/登录作答，主持人手机端控制节奏，系统自动统计积分并展示排行榜。
3. **互动游戏积分**：限时配对（手机上牌面全开，限时内点选相同的两张，得分只看自己）和照片抢答（按名次给分）。
4. **主观评分题**：快问快答/节目/才艺这类没有标准答案的环节，当作普通问题出现，按管理端设定走"主持人现场手动加分"或"观众投票打分（平均分换算成加分）"两种模式之一；还支持"看照片猜人"这种单独的猜人玩法（和配对游戏是两种不同玩法）。
5. **随机点名**：现场气氛冷场时，主持人一键随机抽一个参与者。
6. **抽奖**：实物/积分奖品，大转盘或摇奖机（按物理过程运动），押积分换票数，大屏实时展示带照片的中奖名单。
7. **弹幕**：观众随时发一句话滚动展示在大屏，主持人/管理端可管控。

详细规划见：

| 文档 | 内容 |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | 总体架构、角色、各功能流程（总览，先读这个） |
| [`docs/INTERACTIONS.md`](docs/INTERACTIONS.md) | 全部互动形式与类别总表 |
| [`docs/QUESTION-BANK.md`](docs/QUESTION-BANK.md) | 题库批量导入模板与填写说明 |
| [`docs/DATA-MODEL.md`](docs/DATA-MODEL.md) | 数据表结构、实时广播事件 |
| [`docs/REGISTRATION-AUTH.md`](docs/REGISTRATION-AUTH.md) | 注册端账号体系（用户名/密码/安全问题） |
| [`docs/LOTTERY.md`](docs/LOTTERY.md) | 抽奖系统（转盘/摇奖机、押分换票） |
| [`docs/DANMAKU.md`](docs/DANMAKU.md) | 弹幕系统（发送、预设与特效、展示密度控制） |
| [`docs/SCREEN-THEME.md`](docs/SCREEN-THEME.md) | 大屏视觉主题（配色/背景/花字），设计师的工作范围 |
| [`docs/SCREEN-LAYOUT.md`](docs/SCREEN-LAYOUT.md) | 大屏各画面的内容排版规范，产品侧固定骨架 |
| [`docs/SCALE-AND-TESTING.md`](docs/SCALE-AND-TESTING.md) | 并发能力实测、写入排队与压测脚本 |
| [`docs/UI-REQUIREMENTS.md`](docs/UI-REQUIREMENTS.md) | 五个端的 UI 需求清单，给设计师/前端用 |

## 五个端（角色）

| 端 | 使用者 | 使用时机 | 设备 | 职责 |
|---|---|---|---|---|
| **注册端** registration | 参与者 | 活动前（现场也可补录） | 任意设备，可独立部署在公网或本地 | 注册账号（用户名+密码+安全问题）、填昵称、上传照片1、照片2（是否必填由管理员设置） |
| **管理端** admin | 组织者/管理员 | 活动前 | 电脑为主 | 导入注册数据、审核真实姓名、编排题目/游戏/抽奖、设置分值与得分上限、分组、配置弹幕预设短语/表情 |
| **主持人端** host | 主持人（现场，通常无专职播控） | 活动现场 | 手机浏览器 | 选阶段、开始/结束/结算、设置配对游戏的数量与时长、随机点名、发起抽奖、切换排行榜模式、弹幕管控 |
| **大屏端** screen | 全场观众（被动看） | 活动现场 | 投影仪/电视，浏览器全屏 | 展示二维码、题目/游戏/抽奖画面、倒计时、人数动画、排行榜、弹幕 |
| **观众端** audience | 现场观众 | 活动现场 | 手机浏览器 | 登录加入、答题、玩配对类游戏、发弹幕、抽奖押分 |

**管理端 vs 主持人端** 是两个完全独立的角色：管理端用于活动开始之前把"剧本"排好，主持人端只在现场做播控动作，
操作尽量简单（大按钮、手机可单手操作）。

## 部署方式

纯 Web 系统，**现场本地局域网部署**，不依赖外网：
- 一台电脑（或 Mac mini / NAS）作为 Server，运行 Node.js 服务；
- 现场所有设备（投影电脑、手机）连接同一 Wi-Fi 路由器；
- 大屏端：`http://<server-ip>:端口/screen`　观众端（扫码进入）：`http://<server-ip>:端口/play?...`
- 主持人端：`http://<server-ip>:端口/host`　管理端：`http://<server-ip>:端口/admin`（活动前配置）
- 注册端：可独立部署，域名/地址与本系统无关，只需最终能把数据导出/导入进来

设计目标支撑 **50～100 人同时在线**，写入排队与压测计划见 `docs/SCALE-AND-TESTING.md`。

## 技术栈

- 后端：Node.js + Express + Socket.IO（实时广播）+ SQLite（better-sqlite3，WAL 模式）+ 应用层写入队列
- 前端：Vue 3 + Vite，五个独立的轻量 SPA，共用一套 UI 组件（大按钮风格）
- 二维码：`qrcode` 库服务端动态生成

## 目录结构

```
LeParty/
├── docs/                   # 规划与设计文档（见上表）
├── server/                 # Node.js + Socket.IO 后端
│   └── src/
│       ├── routes/         # REST 接口（活动/题目/游戏/抽奖/弹幕管理、注册、员工账号、上传）
│       ├── sockets/        # Socket.IO 事件处理（realtime.js 为实际使用的入口）
│       ├── services/       # 业务逻辑（结算、积分、抽奖、测试数据）
│       ├── db.js           # SQLite 初始化与增量迁移
│       └── schema.sql      # 表结构
├── client-shared/          # 前端共用组件与样式；matchGame.js（配对规则）同时被服务端引用
├── test-load/              # 并发压测脚本
├── client-registration/    # 注册端（可独立部署，含账号/照片上传）
├── client-admin/           # 管理端：活动前配置题目/游戏/抽奖/分值/分组/审核、导入注册数据
├── client-host/            # 主持人端：现场播控（手机）
├── client-screen/          # 大屏展示端
└── client-audience/        # 观众答题/游戏/弹幕/抽奖端（手机）
```

## 快速启动

```bash
# 1. 安装依赖
npm install

# 2. 构建五个 Vue 3 + Vite + Tailwind 客户端
npm run build

# 3. 启动本地局域网服务端（默认监听 0.0.0.0:33333）
npm start
```

端口等设置写在根目录的 `.env` 里（参考 `.env.example`，需要 Node.js 22.9 或更新版本）。

启动后控制台会打印本机局域网地址，五端入口分别为：
- **管理端（活动前编排）**：`http://<server-ip>:33333/admin/`
- **大屏端（投影仪全屏）**：`http://<server-ip>:33333/screen/`
- **主持人端（手机播控）**：`http://<server-ip>:33333/host/`
- **观众端（扫码互动）**：`http://<server-ip>:33333/play/`
- **注册端（报名与照片裁剪）**：`http://<server-ip>:33333/registration/`

### 账号

- **管理员 / 主持人**：首次启动且员工表为空时自动创建 `admin`、`host` 两个账号，密码取环境变量 `ADMIN_DEFAULT_PASSWORD` / `HOST_DEFAULT_PASSWORD`，写在根目录的 `.env` 里（复制 `.env.example` 修改）。代码里没有默认密码：未设置时随机生成，只在首次启动的日志里显示一次。重设已有账号的密码、线上如何设置，见 `.env.example` 和 [`deploy/README-DEPLOY.md`](deploy/README-DEPLOY.md)。
- **测试观众**：管理端"一键生成/重置测试数据"会创建 50 人，用户名 `demo01`～`demo50`，密码 `1234`。状态分为正常、停用、封禁；大部分带职业头像测试照片；另有待审核、已拒绝的报名供测试审核流程。"重置"会清空本场的节目单、参与者和积分；正式活动前请清除测试数据。

### 现场提示

- 大屏右上角只有一个菜单按钮（鼠标移上去变清晰），点开后有：音效、全屏、二维码、待机画面切换、篝火操作。
- 浏览器要求先点击一次大屏页面才会播放声音。
- **开奖的大屏需要在同一浏览器里登录过管理端或主持人端**，否则无法开奖。
- 更新代码后需重新 `npm run build`；改了服务端或 `client-shared/matchGame.js` 还要重启服务。

### 验证

```bash
npm run test:registration   # 另有 test:majority / test:mutual / test:logo / test:rules
npm run test:smoke          # 端到端冒烟，需先启动服务
npm run test:load           # 60 人并发压测，可用 LOAD_USERS=100 调整
```

压测和冒烟会写入数据，请指向测试实例（`BASE_URL=...`），不要对正式数据库运行。

## 当前状态

五端与后端已实现。单元/接口测试、端到端冒烟和并发压测通过。

已知问题：
- 主持人重置关卡不会扣回已发的积分，重新结算会再发一次。
- 照片轮播和照片抢答仍会使用待审核报名的照片（限时配对只用已审核的）。

## 许可证

[GNU AGPL-3.0](LICENSE)，附加署名要求见 [NOTICE](NOTICE)。以这两个文件的原文为准，大意如下：

- **免费使用，包括商用**：同学聚会、公司年会可以用，活动承办机构拿去做收费服务也可以。
- **修改后继续开源**：分发修改版，或让他人通过网络使用修改版时，须按 AGPL-3.0 向对方提供完整源码。
- **保留署名**：须保留 `NOTICE` 文件和界面上的项目名称、作者及联系方式，可以在旁边加上自己的品牌。
- **标明改动**：修改版须注明与原版不同。

署名内容在 `client-shared/attribution.js`，显示在报名页和观众、主持人、管理端的登录页，大屏上不显示。

## 作者与联系方式

- 作者：Lecode 乐程（[官网](https://www.lecode.com.cn/labs/)）
- 邮箱：lecode_labs@outlook.com
- 源码：<https://github.com/yancaoshi/LeParty>
