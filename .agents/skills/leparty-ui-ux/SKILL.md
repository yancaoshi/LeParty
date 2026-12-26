---
name: leparty-ui-ux
description: >-
  UI/UX design, mobile-first ergonomics, gesture interaction, and 10-foot big-screen
  guidelines for 乐聚互动 · LeParty (LeParty Multi-Screen Live Interactive Platform).
  Use whenever creating, modifying, or reviewing any screen or component across
  client-audience, client-registration, client-host, client-screen, client-admin, or client-shared.
---

# 乐聚互动 · LeParty UI/UX 与多屏交互规范

> **品牌名片**：`乐聚互动`（全称：`乐聚多屏互动平台`） / `LeParty`（全称：`LeParty Multi-Screen Live Interactive Platform`）
> **视觉标识**：透明底复古迪斯科闪光球图标（`client-shared/assets/icons/`），深丝绒暗背景 + 浅暖白文字 + 从闪光球提取的落日珊瑚粉与冰镜青强调色。

## 0. 迪斯科球官方色彩系统（6 色 Token，定义于 `client-shared/styles/base.css`）

为兼顾**暗场投屏防眩光**与**手机 OLED 高级感**，统一采用「深底浅字 + 克制霓虹光感」：

| 角色 | CSS 变量 | 色值 | 用途 |
| --- | --- | --- | --- |
| 深丝绒底色 | `--lp-bg` | `#080C18` | 页面主背景（配合顶部极淡落日粉/镜青舞台柔光 `.lp-stage-bg`） |
| 暗玻璃卡片面 | `--lp-surface` / `--lp-surface-2` | `#11182B` / `#18223B` | 卡片容器与输入框底色，边框 `#253352` |
| 浅暖云白文字 | `--lp-text` / `--lp-muted` | `#F3F5FB` / `#98A6C2` | 主文字（对比度 > 14:1）与次要说明（对比度 > 6.5:1） |
| 主行动色（落日珊瑚粉） | `--lp-primary-from` → `--lp-primary-to` | `#F56A4D` → `#E83E8C` | 唯一主 CTA 按钮（`.lp-btn-primary`），替代千篇一律的默认蓝紫 |
| 聚焦与互动色（冰镜霓虹青） | `--lp-cyan` | `#38D9F5` | 输入框 `focus-visible` 光环、裁剪框边框、次级链接与滑块 |
| 星光提示色（香槟琥珀） | `--lp-amber` | `#FBBF54` | 谨慎提示、待审核标签、修改入口；成功用 `#22C58B`，错误用 `#FB7185` |

**克制原则**：一屏只让主 CTA 与品牌图标承载炫彩，其余卡片与表单保持沉稳哑光深底，绝不堆砌五颜六色的渐变卡片。

## 1. 客户端形态分层（先判端，再设计）

| 端 | 目录 | 形态定位 | 体验优先级 |
| --- | --- | --- | --- |
| 观众互动端 | `client-audience` (`/play/`) | **纯手机端** | 单手拇指操作、手势抽屉、弱网秒回、零误触 |
| 活动报名端 | `client-registration` (`/registration/`) | **纯手机端** | 16px 清晰表单、即时字段校验、双指缩放裁剪、左/右滑手势 |
| 主持人播控端 | `client-host` (`/host/`) | **纯手机端** | 单手底部四大控制键、强防误触确认、序号快速定位 |
| 大屏展示端 | `client-screen` (`/screen/`) | **投屏 10 英尺端** | 远距离可读（标题 ≥ 48px、正文 ≥ 28px）、零后台入口泄露 |
| 管理后台 | `client-admin` (`/admin/`) | **桌面端优先** | 高效表格、批量导入导出、实时预览与演练测试 |

---

## 2. 手机端硬性体验红线（适用于 `client-audience` / `client-registration` / `client-host`）

### 2.1 字号与可读性（375px–430px 普通手机清晰可读）
- **所有输入框 `<input>` / `<select>` / `<textarea>` 必须 ≥ `16px`（`text-base`）**：既确保普通手机清晰易读，又避免 iOS Safari 聚焦输入时触发页面自动放大错位。
- **表单标签与正文** ≥ `14px`（`text-sm`）；辅助说明、错误提示、徽章 ≥ `12px`（`text-xs`），避免在手机端使用 `10px` 以下难以辨认的字号。
- **登录页/首屏品牌图标**：手机端主图标 ≥ `96px`（`w-24 h-24`），顶栏小图标 ≥ `32px`（`w-8 h-8`），使用透明底 RGBA PNG，不出现生硬黑底方块。

### 2.2 触控热区与全面屏安全区
- **主操作按钮**：高度 ≥ `48px–52px`（`min-h-[48px]` / `min-h-[52px]`），全宽或大块单行，文字 `text-base font-black`。
- **次要按钮与链接**：可点击高度 ≥ `40px–44px`，相邻按钮间距 ≥ `8px`（`gap-2`）。
- **即时触控反馈**：所有可点击元素统一带 `touch-action: manipulation` 与 `active:scale-[0.98]` 轻按反馈。
- **底部安全区**：所有手机端 `index.html` 必须带 `viewport-fit=cover`，底部固定栏使用 `.safe-bottom`（`padding-bottom: max(0.875rem, env(safe-area-inset-bottom))`），防止被全面屏 Home 条遮挡。

### 2.3 手势操作优先（Gesture-First）
- **图片裁剪**：上传通过清晰度校验后**直接进入大框裁剪**（不增加冗余中间步），支持**单指拖动平移 + 双指捏合缩放（Pinch-to-Zoom）**，同时保留滑块便于单手操作。
- **抽屉与弹层**：底部抽屉（如弹幕栏）配备顶部拖动手柄，支持**上滑展开 / 下滑收起**；全屏抽屉（如个人中心）顶栏支持**下拉关闭**。
- **分步表单**：非手势冲突区（排除裁剪画布与输入框，标注 `data-gesture-ignore`）支持**右滑返回上一步**；步骤切换使用 `v-show` 保持组件状态，切回时不丢失已上传照片或构图。
- **按钮与区域直达**：上传区整块可点，无需去角落找小按钮；已有内容时在下方提供清晰操作条（重新上传 / 调整构图 / 移除）。

### 2.4 非侵入式浮层与反馈
- **Toast 提示**：必须通过 `<Teleport to="body">` 挂载在**屏幕右上角**（`fixed top-4 right-4 z-[9999]`），短暂自动消失，**绝不能进入文档流挤压或顶起页面元素**。
- **表单即时校验**：手机号、用户名唯一性、学号/工号唯一性、两次确认密码均在当前步骤内实时反馈，不把错误拖到最后一步提交才暴露。
- **文案去内部化**：不向普通用户暴露内部技术实现细节（如“输出 512×512”），只用自然语言说明清晰度要求或操作指引。

---

## 3. 多端部署与子路径兼容约束
- 所有前端 `vite.config.js` 保持 `base: "./"`，全部 API / 静态资源 / 图标 / 跨端链接通过 `withBase()` 或相对路径引用，确保同一份构建产物可零重建运行在 `/`、`/party30`、`/partytest` 等任意子路径下。
- 默认无后缀根路径 `/` 指向大屏展示端 `/screen/`（`REGISTRATION_ONLY=1` 时指向 `/registration/`），绝不暴露管理端或主持人端入口链接。
- 共享组件（`client-shared/components/`）的 Tailwind 工具类由 `client-shared/styles/base.css` 中的 `@source "..";` 统一扫描，修改共享组件后须验证对应端 CSS 类生成完整。

## 4. 改完 UI 后的自检清单
1. 在 `375×812` 手机视口下检查：无横向溢出、输入框均为 16px、按钮高度 ≥ 44–52px、底部栏适配安全区。
2. 触发 Toast 与弹窗：确认悬浮于右上角/居中遮罩，不顶起或遮挡原布局。
3. 执行对应端的 `npm run build:<app>` 或 `npm run build` 确认构建通过；涉及注册流程时运行 `npm run test:registration`。
