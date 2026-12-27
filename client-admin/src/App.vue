<template>
  <div class="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col">
    <!-- ==================== ADMIN STAFF LOGIN GATE ==================== -->
    <div v-if="!staffUser" class="flex-1 flex items-center justify-center p-4">
      <div class="bg-[#131B2B] border border-slate-800 rounded-2xl max-w-sm w-full p-6 space-y-5 shadow-2xl">
        <div class="text-center space-y-2.5">
          <EventLogo :logo="brandingLogo" class="w-44 h-44 sm:w-48 sm:h-48 mx-auto drop-shadow-[0_10px_28px_rgba(0,0,0,0.55)]" />
          <h1 class="text-lg font-black text-white">乐聚互动 · LeParty 管理端登录</h1>
          <p class="text-xs text-slate-400">需要「管理员」角色账号登录</p>
        </div>

        <div class="space-y-3">
          <div>
            <label class="text-xs text-slate-400 block mb-1">管理员账号</label>
            <input v-model="staffLoginForm.username" placeholder="请输入管理员账号" @keyup.enter="doStaffLogin" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500" />
          </div>
          <div>
            <label class="text-xs text-slate-400 block mb-1">密码</label>
            <input v-model="staffLoginForm.password" type="password" placeholder="输入密码" @keyup.enter="doStaffLogin" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500" />
          </div>
          <button @click="doStaffLogin" :disabled="staffLoading" class="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-black text-sm">
            {{ staffLoading ? "验证中..." : "登录管理后台" }}
          </button>
        </div>
        <AttributionFooter />
      </div>
    </div>

    <!-- ==================== AUTHENTICATED ADMIN DASHBOARD ==================== -->
    <template v-else>
      <!-- TOP ADMIN HEADER -->
      <header class="sticky top-0 z-40 bg-[#0F1522]/95 backdrop-blur border-b border-slate-800">
        <div class="max-w-[1440px] mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5 cursor-pointer select-none" @click="onLogoClick" title="连点 3 次切换彩排标识">
            <img :src="withBase('/shared/assets/icons/icon-192.png')" alt="LeParty 乐聚" class="w-8 h-8 shrink-0" />
            <div class="leading-tight">
              <div class="text-sm font-bold text-white flex items-center gap-2">
                乐聚互动 · LeParty 管理端
                <span v-if="testMode" class="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">彩排模式</span>
              </div>
              <div class="text-[11px] text-slate-400 hidden sm:block">当前操作员：{{ staffUser.display_name }}（{{ staffUser.role === "admin_host" ? "管理员+主持人" : "管理员" }}）</div>
            </div>
          </div>

          <!-- Session Selector & Quick Links -->
          <div class="flex items-center gap-2">
            <template v-if="registrationOnly">
              <span class="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold whitespace-nowrap">预报名模式</span>
              <a :href="withBase('/registration/')" target="_blank" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-bold whitespace-nowrap">打开报名页 ↗</a>
            </template>
            <template v-else>
              <select
                v-if="sessions.length"
                v-model="sessionId"
                @change="loadSession"
                class="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white max-w-[200px]"
              >
                <option v-for="s in sessions" :key="s.id" :value="s.id">{{ s.name }}</option>
              </select>
              <button @click="showNewSession = true" class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold whitespace-nowrap">
                + 新建活动
              </button>
              <a v-if="sessionId" :href="withBase(`/screen/?session=${sessionId}`)" target="_blank" class="hidden lg:inline-block px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold">大屏端 ↗</a>
              <a v-if="sessionId" :href="withBase(`/host/?session=${sessionId}`)" target="_blank" class="hidden lg:inline-block px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-bold">主持人端 ↗</a>
              <a v-if="sessionId" :href="withBase(`/play/?session=${sessionId}`)" target="_blank" class="hidden lg:inline-block px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-bold">观众端 ↗</a>
            </template>
            <button @click="logoutStaff" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 text-xs font-semibold">退出</button>
          </div>
        </div>
      </header>

      <!-- NEW SESSION MODAL -->
      <div v-if="showNewSession" class="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
        <div class="bg-[#161F33] border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4">
          <h2 class="text-base font-black text-white">创建新聚会 / 年会活动</h2>
          <div>
            <label class="text-xs text-slate-400 block mb-1">活动名称</label>
            <input v-model="newSessionName" placeholder="例如：2026 同学聚会 / 公司年会盛典" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white" />
          </div>
          <label class="flex items-center gap-2 text-xs text-amber-300 cursor-pointer">
            <input v-model="newSessionSeed" type="checkbox" class="accent-amber-500" />
            同时生成一套完整测试数据（含序号/工号参会人、重名与停用示例、分组、全类型环节与抽奖）
          </label>
          <div class="flex justify-end gap-2">
            <button @click="showNewSession = false" class="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">取消</button>
            <button @click="createSession" class="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">立即创建</button>
          </div>
        </div>
      </div>

      <!-- MAIN LAYOUT -->
      <main class="flex-1 max-w-[1440px] w-full mx-auto p-4 lg:p-6">
        <div v-if="!sessionId && !registrationOnly" class="bg-[#131B2B] border border-slate-800 rounded-2xl p-12 text-center space-y-4">
          <div class="text-5xl">🎉</div>
          <h2 class="text-xl font-black text-white">欢迎使用 乐聚多屏互动平台（LeParty）</h2>
          <p class="text-xs text-slate-400 max-w-md mx-auto">先创建一个活动场次，可一键生成完整测试数据体验全部流程，也能一键重置或清空后用于正式现场。</p>
          <button @click="showNewSession = true" class="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black">
            + 创建第一场活动
          </button>
        </div>

        <div v-else class="bg-[#131B2B] border border-slate-800 rounded-2xl overflow-clip flex flex-col md:flex-row min-h-[680px]">
          <!-- LEFT SIDEBAR -->
          <aside
            class="shrink-0 bg-[#0E1420] border-b md:border-b-0 md:border-r border-slate-800 transition-[width] duration-200"
            :class="navCollapsed ? 'md:w-16' : 'md:w-52'"
          >
            <nav class="p-3 space-y-1 md:sticky md:top-14" aria-label="管理后台分区">
              <div class="flex items-center justify-between h-9">
                <span class="px-3 text-[11px] font-bold tracking-wider text-slate-500 whitespace-nowrap" :class="{ 'md:hidden': navCollapsed }">管理后台分区</span>
                <button
                  type="button"
                  @click="toggleNav"
                  :aria-expanded="!navCollapsed"
                  :aria-label="navCollapsed ? '展开菜单' : '收起菜单'"
                  :title="navCollapsed ? '展开菜单' : '收起菜单'"
                  class="hidden md:flex w-10 h-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <component :is="navCollapsed ? PanelLeftOpen : PanelLeftClose" class="w-[18px] h-[18px]" />
                </button>
              </div>
              <button
                v-for="nav in NAVS"
                :key="nav.key"
                type="button"
                @click="activeTab = nav.key"
                :aria-current="activeTab === nav.key ? 'page' : undefined"
                :aria-label="nav.badge ? `${nav.label}，${nav.badge}` : nav.label"
                :title="navCollapsed ? (nav.badge ? `${nav.label}（${nav.badge}）` : nav.label) : undefined"
                class="relative w-full h-10 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2.5"
                :class="[activeTab === nav.key ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800', { 'md:px-0 md:justify-center': navCollapsed }]"
              >
                <component :is="nav.icon" class="w-[18px] h-[18px] shrink-0" />
                <span class="flex-1 text-left whitespace-nowrap" :class="{ 'md:hidden': navCollapsed }">{{ nav.label }}</span>
                <span v-if="nav.badge" class="px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap bg-amber-500/25 text-amber-300" :class="{ 'md:hidden': navCollapsed }">{{ nav.badge }}</span>
                <!-- 收起后，有待审报名时用小圆点提示 -->
                <span v-if="navCollapsed && nav.alert" class="hidden md:block absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400"></span>
              </button>
            </nav>
          </aside>

          <!-- RIGHT WORKSPACE -->
          <div class="flex-1 min-w-0 p-5">
            <!-- TAB: BRANDING (REGISTRATION-ONLY MODE) -->
            <div v-if="activeTab === 'branding'" class="space-y-4">
              <EventLogoPanel
                endpoint="/api/registrations/branding"
                :event-logo="brandingLogo"
                @refresh="loadBrandingOnly"
              />
            </div>

            <!-- TAB 1: OVERVIEW, QR CODES & ONE-CLICK TEST DATA CENTER -->
            <div v-if="activeTab === 'overview'" class="space-y-6 text-xs">
              <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div v-for="card in qrCards" :key="card.title" class="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col items-center text-center gap-3">
                  <div class="text-sm font-black text-white">{{ card.title }}</div>
                  <div class="p-3 bg-white rounded-2xl">
                    <img v-if="card.qr" :src="card.qr" class="block w-40 max-w-full aspect-square" />
                  </div>
                  <a :href="card.url" target="_blank" class="text-[11px] font-mono text-indigo-400 hover:underline break-all">{{ card.url }}</a>
                </div>
              </div>

              <!-- Event Logo Manager -->
              <EventLogoPanel
                v-if="sessionId"
                :session-id="sessionId"
                :event-logo="fullState?.session?.event_logo || null"
                @refresh="loadSession"
              />

              <!-- Session Access & Registration Policy -->
              <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4">
                <h3 class="text-sm font-bold text-white">活动准入、注册审核与互动开关</h3>
                <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  <label class="flex items-center justify-between p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer gap-2">
                    <div>
                      <div class="font-bold text-white">允许新观众加入</div>
                      <div class="text-[11px] text-slate-400">总开关，关闭后拒绝新加入</div>
                    </div>
                    <input type="checkbox" v-model="settingsForm.allow_join" @change="saveSettings" class="w-4 h-4 accent-indigo-500 shrink-0" />
                  </label>
                  <label class="flex items-center justify-between p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer gap-2">
                    <div>
                      <div class="font-bold text-white">允许现场临时加入</div>
                      <div class="text-[11px] text-slate-400">免注册填昵称/工号直接入场</div>
                    </div>
                    <input type="checkbox" v-model="settingsForm.allow_guest_join" @change="saveSettings" class="w-4 h-4 accent-emerald-500 shrink-0" />
                  </label>
                  <label class="flex items-center justify-between p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer gap-2">
                    <div>
                      <div class="font-bold text-amber-300">注册需管理员审核</div>
                      <div class="text-[11px] text-slate-400">关闭则自助注册后可直接参与</div>
                    </div>
                    <input type="checkbox" v-model="settingsForm.require_registration_approval" @change="saveSettings" class="w-4 h-4 accent-amber-500 shrink-0" />
                  </label>
                  <div class="flex items-center justify-between p-3 rounded-xl bg-slate-950 border border-slate-800 gap-2">
                    <div>
                      <div class="font-bold text-white">随机点名奖励分</div>
                      <div class="text-[11px] text-slate-400">0 为纯互动不加分</div>
                    </div>
                    <input v-model.number="settingsForm.spotlight_reward_points" @change="saveSettings" type="number" min="0" class="w-16 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-center text-white font-bold" />
                  </div>
                </div>
              </div>

              <!-- One-Click Complete Test Data Center -->
              <div class="bg-amber-500/10 border border-amber-500/35 rounded-2xl p-5 space-y-3">
                <div>
                  <div class="text-sm font-black text-amber-300">🧪 一键测试数据中心（生成 / 重置 / 清除）</div>
                  <div class="text-slate-300 mt-1 leading-relaxed">
                    一键生成完整演练数据：包含 12 位带序号（#1～#12）与工号（EMP-001～EMP-012）的参会人（含重名示例与 1 个停用状态示例）、3 个分组、9 类全流程环节（照片轮播/H5小游戏/选择/填空/快问快答/观众投票/经典连连看/照片抢答/抽奖）及 2 轮已押分抽奖。彩排结束后可一键重置或彻底清除。
                  </div>
                </div>
                <div class="flex flex-wrap gap-2.5 pt-1">
                  <button @click="seedTestData" class="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black">
                    ✨ 一键生成完整测试数据
                  </button>
                  <button @click="confirmResetTestData" class="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold">
                    🔄 一键重置测试数据
                  </button>
                  <button @click="clearVirtualOnly" class="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold">
                    🧹 仅清除虚拟参会人
                  </button>
                  <button @click="confirmClearAll" class="px-4 py-2.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-300 font-bold">
                    🗑️ 一键清空本场全部测试数据
                  </button>
                </div>
              </div>
            </div>

            <!-- TAB 2: PARTICIPANTS & DESKTOP IMPORT -->
            <ParticipantsPanel
              v-else-if="activeTab === 'participants'"
              :session-id="sessionId"
              :participants="fullState?.participants || []"
              :groups="fullState?.groups || []"
              @refresh="loadSession"
            />

            <!-- TAB 3: STAFF & ROLES -->
            <StaffPanel
              v-else-if="activeTab === 'staff'"
              :registrants="registrants"
            />

            <!-- TAB 4: THEME -->
            <ThemePanel
              v-else-if="activeTab === 'theme' && fullState?.theme"
              :session-id="sessionId"
              :theme="fullState.theme"
              :event-logo="fullState?.session?.event_logo || null"
              @updated="loadSession"
            />

            <!-- TAB 5: STAGES -->
            <StagesPanel
              v-else-if="activeTab === 'stages'"
              :session-id="sessionId"
              :stages="fullState?.stages || []"
              :participants="fullState?.participants || []"
              :lottery-rounds="fullState?.lotteryRounds || []"
              @refresh="loadSession"
            />

            <!-- TAB 6: LOTTERY -->
            <LotteryPanel
              v-else-if="activeTab === 'lottery'"
              :session-id="sessionId"
              :prizes="fullState?.prizes || []"
              :lottery-rounds="fullState?.lotteryRounds || []"
              @refresh="loadSession"
            />

            <!-- TAB 7: GROUPS -->
            <div v-else-if="activeTab === 'groups'" class="space-y-5 text-xs">
              <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
                <h3 class="text-sm font-bold text-white">分组对抗设置</h3>
                <div class="flex flex-wrap gap-2">
                  <input v-model="groupForm.name" placeholder="分组名称（如：组1、组2）" class="flex-1 min-w-[180px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                  <input v-model="groupForm.color" type="color" class="w-10 h-9 rounded-lg bg-transparent border border-slate-700 cursor-pointer" />
                  <select v-model="groupForm.aggregate_method" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                    <option value="sum">总分汇总</option>
                    <option value="average">组内平均分</option>
                    <option value="max">组内最高分</option>
                  </select>
                  <button @click="addGroup" class="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold">+ 创建分组</button>
                </div>
                <div class="flex flex-wrap gap-2 pt-1">
                  <div v-for="g in fullState?.groups || []" :key="g.id" class="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-2">
                    <span class="w-3 h-3 rounded-full" :style="{ background: g.color }"></span>
                    <span class="font-bold text-white">{{ g.name }}</span>
                    <span class="text-slate-400">({{ g.aggregate_method }})</span>
                    <button @click="deleteGroup(g.id)" class="text-rose-400 ml-1">✕</button>
                  </div>
                </div>
              </div>
            </div>

            <!-- TAB 8: DANMAKU -->
            <div v-else-if="activeTab === 'danmaku'" class="space-y-5 text-xs">
              <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
                <h3 class="text-sm font-bold text-white">弹幕密度控制与节流（不做内容审核，发送即展示）</h3>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div class="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <label class="text-slate-400 block mb-1">同屏最少目标并发</label>
                    <input v-model.number="settingsForm.danmaku_min_concurrency" @change="saveSettings" type="number" min="1" max="20" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-bold" />
                  </div>
                  <div class="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <label class="text-slate-400 block mb-1">同屏最大并发上限</label>
                    <input v-model.number="settingsForm.danmaku_max_concurrency" @change="saveSettings" type="number" min="2" max="30" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-bold" />
                  </div>
                  <div class="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <label class="text-slate-400 block mb-1">单人发送冷却（秒）</label>
                    <input v-model.number="settingsForm.danmaku_cooldown_sec" @change="saveSettings" type="number" min="0" max="60" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-bold" />
                  </div>
                </div>
              </div>

              <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
                <h3 class="text-sm font-bold text-white">预设短语 & 表情彩蛋映射</h3>
                <div class="grid grid-cols-1 md:grid-cols-5 gap-2">
                  <select v-model="dmForm.kind" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                    <option value="text">预设短语</option>
                    <option value="emoji">表情彩蛋</option>
                  </select>
                  <input v-model="dmForm.label" placeholder="内容（如：🎉 祝贺！）" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                  <select v-model="dmForm.sound_url" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                    <option value="">无音效</option>
                    <option value="/shared/assets/sounds/fireworks.wav">🎆 烟花音效</option>
                    <option value="/shared/assets/sounds/applause.wav">👏 掌声音效</option>
                    <option value="/shared/assets/sounds/fanfare.wav">🎺 礼炮号角</option>
                    <option value="/shared/assets/sounds/ding.wav">🔔 清脆提示</option>
                  </select>
                  <select v-model="dmForm.visual_effect" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                    <option value="">无视觉特效</option>
                    <option value="confetti">🎊 全屏礼花彩带</option>
                    <option value="flash">⚡ 金光闪屏</option>
                    <option value="shake">📳 屏幕震动</option>
                  </select>
                  <button @click="addDanmakuPreset" class="py-2 rounded-xl bg-indigo-600 text-white font-bold">+ 添加预设</button>
                </div>
                <div class="flex flex-wrap gap-2 pt-1">
                  <div v-for="p in fullState?.danmakuPresets || []" :key="p.id" class="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-2">
                    <span class="font-bold text-white">{{ p.label }}</span>
                    <span v-if="p.visual_effect" class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">{{ p.visual_effect }}</span>
                    <button @click="deleteDanmakuPreset(p.id)" class="text-rose-400">✕</button>
                  </div>
                </div>
              </div>
            </div>

            <!-- TAB 9: REGISTRATION AUDIT + IMPORT/EXPORT + CONFLICTS -->
            <div v-else-if="activeTab === 'audit'" class="space-y-6 text-xs">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 class="text-sm font-bold text-white">注册名单审核 & 注册包（含照片）导入导出</h3>
                  <p class="text-slate-400">
                    当前审核模式：<span class="font-bold" :class="settingsForm.require_registration_approval ? 'text-amber-300' : 'text-emerald-300'">{{ settingsForm.require_registration_approval ? "需审核通过后方可参与" : "免审直通（仅拦截已拒绝账号）" }}</span>（可在「活动与二维码」切换）
                  </p>
                </div>
                <div class="flex gap-2">
                  <button @click="exportRegistrants" class="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 font-bold">
                    ⬇ 导出注册包（含照片）
                  </button>
                  <label class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer">
                    ⬆ 导入注册包（含照片）
                    <input type="file" accept=".json" class="hidden" @change="importRegistrants" />
                  </label>
                </div>
              </div>

              <!-- 报名表照片设置 -->
              <div class="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5">
                <div>
                  <div class="text-sm font-bold text-white">报名表照片设置</div>
                  <p class="text-slate-400">照片用于现场互动游戏（如照片配对、照片抢答）。不勾选则为选填，修改后立即生效。</p>
                </div>
                <div class="flex gap-5">
                  <label v-for="n in [1, 2]" :key="n" class="flex items-center gap-2 min-h-9 text-slate-200 font-semibold cursor-pointer">
                    <input type="checkbox" v-model="photoRules[`photo${n}`]" @change="savePhotoRules" class="w-4 h-4 accent-indigo-500" />
                    照片{{ n }} 必填
                  </label>
                </div>
              </div>

              <div class="space-y-2">
                <div v-for="r in registrants" :key="r.id" class="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div class="flex items-center gap-3">
                    <div class="flex -space-x-2">
                      <AvatarBadge :photo="r.photo_now_path" avatar="🧑" :name="r.name" size="md" />
                      <AvatarBadge v-if="r.photo_old_path" :photo="r.photo_old_path" avatar="👶" :name="r.name" size="md" />
                    </div>
                    <div>
                      <div class="font-bold text-white text-sm flex items-center gap-2">
                        {{ r.name }}
                        <span v-if="r.employee_no" class="px-1.5 py-0.5 rounded bg-slate-800 font-mono text-[11px] text-sky-300">{{ r.employee_no }}</span>
                        <span class="text-xs font-mono text-slate-400">@{{ r.username }}</span>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold" :class="approvalBadge(r.admin_approval_status)">
                          {{ approvalText(r.admin_approval_status) }}
                        </span>
                      </div>
                      <div class="text-slate-400 mt-0.5">
                        {{ r.note || "无备注" }} · {{ r.phone || "未填手机" }} · 来源：{{ r.source === "online_pre_reg" ? "公网/批量导入" : "现场注册" }}
                      </div>
                    </div>
                  </div>
                  <div class="flex gap-2">
                    <button @click="setApproval(r.id, 'approved')" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">通过</button>
                    <button @click="setApproval(r.id, 'rejected')" class="px-3 py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white font-bold">拒绝</button>
                  </div>
                </div>
                <div v-if="!registrants.length" class="p-6 text-center text-slate-500 border border-dashed border-slate-800 rounded-xl">暂无注册记录</div>
              </div>

              <!-- Sync Conflicts Review -->
              <div v-if="conflicts.answerConflicts.length || conflicts.gameConflicts.length" class="bg-amber-500/10 border border-amber-500/35 rounded-2xl p-4 space-y-3">
                <h3 class="text-sm font-bold text-amber-300">⚠️ 数据同步冲突复核（is_conflict）</h3>
                <div v-for="c in conflicts.gameConflicts" :key="c.id" class="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <div class="font-bold text-white">{{ c.nickname }} · {{ c.stage_title }}</div>
                    <div class="text-slate-400">原记录：{{ c.correct_count }}组 / {{ c.elapsed_ms }}ms ｜ 冲突提交：{{ c.conflicting_payload?.correct_count }}组 / {{ c.conflicting_payload?.elapsed_ms }}ms</div>
                  </div>
                  <div class="flex gap-2">
                    <button @click="resolveConflict('game', c.id, false)" class="px-3 py-1 rounded-lg bg-slate-800 text-slate-200 font-bold">保留原记录</button>
                    <button @click="resolveConflict('game', c.id, true)" class="px-3 py-1 rounded-lg bg-amber-600 text-white font-bold">采纳新记录</button>
                  </div>
                </div>
                <div v-for="c in conflicts.answerConflicts" :key="c.id" class="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <div class="font-bold text-white">{{ c.nickname }} · {{ c.stage_title }}</div>
                    <div class="text-slate-400">原答案：{{ c.answer_value }} ｜ 冲突提交：{{ c.conflicting_payload?.answer_value }}</div>
                  </div>
                  <div class="flex gap-2">
                    <button @click="resolveConflict('answer', c.id, false)" class="px-3 py-1 rounded-lg bg-slate-800 text-slate-200 font-bold">保留原记录</button>
                    <button @click="resolveConflict('answer', c.id, true)" class="px-3 py-1 rounded-lg bg-amber-600 text-white font-bold">采纳新记录</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </template>

    <ConfirmModal
      :open="modal.open"
      :title="modal.title"
      :description="modal.description"
      :confirm-label="modal.confirmLabel"
      @cancel="modal.open = false"
      @confirm="runModal"
    />
    <ToastContainer />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import { BadgeCheck, ClipboardCheck, Gift, LayoutDashboard, ListChecks, MessageSquareText, Palette, PanelLeftClose, PanelLeftOpen, Shapes, UserCog, Users } from "lucide-vue-next";
import { apiFetch } from "@shared/socket.js";
import { showToast } from "@shared/toast.js";
import AvatarBadge from "@shared/components/AvatarBadge.vue";
import ToastContainer from "@shared/components/ToastContainer.vue";
import EventLogo from "@shared/components/EventLogo.vue";
import AttributionFooter from "@shared/components/AttributionFooter.vue";
import ConfirmModal from "@shared/components/ConfirmModal.vue";
import ThemePanel from "./components/ThemePanel.vue";
import StagesPanel from "./components/StagesPanel.vue";
import LotteryPanel from "./components/LotteryPanel.vue";
import ParticipantsPanel from "./components/ParticipantsPanel.vue";
import StaffPanel from "./components/StaffPanel.vue";
import EventLogoPanel from "./components/EventLogoPanel.vue";
import { withBase } from "@shared/basePath.js";

const STAFF_TOKEN_KEY = "partylive:staff:admin:token";

const staffUser = ref(null);
const staffLoading = ref(false);
const staffLoginForm = reactive({ username: "", password: "" });

const sessions = ref([]);
const sessionId = ref("");
const registrationOnly = ref(false);
const fullState = ref(null);
const qrInfo = ref(null);
const registrants = ref([]);
const brandingLogo = ref(null);
const photoRules = reactive({ photo1: true, photo2: false });
const conflicts = ref({ answerConflicts: [], gameConflicts: [] });

const activeTab = ref("overview");
const showNewSession = ref(false);
const newSessionName = ref("乐聚互动 · LeParty");
const newSessionSeed = ref(true);
const testMode = ref(false);
let logoClicks = 0;

const modal = reactive({ open: false, title: "", description: "", confirmLabel: "确认", fn: null });

const settingsForm = reactive({
  allow_join: true,
  allow_guest_join: true,
  require_registration_approval: false,
  spotlight_reward_points: 0,
  danmaku_min_concurrency: 3,
  danmaku_max_concurrency: 8,
  danmaku_cooldown_sec: 10,
});
const groupForm = reactive({ name: "", color: "#E11D48", aggregate_method: "sum" });
const dmForm = reactive({ kind: "text", label: "", sound_url: "", visual_effect: "" });

const pendingCount = computed(() => registrants.value.filter((r) => r.admin_approval_status === "pending").length);
// 主菜单收起后只显示图标，记在本机
const NAV_KEY = "partylive:admin:navCollapsed";
const navCollapsed = ref(localStorage.getItem(NAV_KEY) === "1");
function toggleNav() {
  navCollapsed.value = !navCollapsed.value;
  localStorage.setItem(NAV_KEY, navCollapsed.value ? "1" : "0");
}

const NAVS = computed(() => {
  if (registrationOnly.value) {
    return [
      { key: "audit", icon: ClipboardCheck, alert: pendingCount.value > 0, label: "注册审核与导出", badge: pendingCount.value ? `${pendingCount.value}待审` : `${registrants.value.length}人` },
      { key: "branding", icon: BadgeCheck, label: "活动标志设置" },
      { key: "staff", icon: UserCog, label: "管理员账号" },
    ];
  }
  return [
    { key: "overview", icon: LayoutDashboard, label: "活动与测试数据" },
    { key: "participants", icon: Users, label: "参会人与名单导入", badge: fullState.value?.participants?.length ? `${fullState.value.participants.length}人` : "" },
    { key: "staff", icon: UserCog, label: "管理员与主持人" },
    { key: "theme", icon: Palette, label: "大屏主题配置" },
    { key: "stages", icon: ListChecks, label: "题库与节目编排" },
    { key: "lottery", icon: Gift, label: "抽奖形式与奖品" },
    { key: "groups", icon: Shapes, label: "分组设置" },
    { key: "danmaku", icon: MessageSquareText, label: "弹幕预设与彩蛋" },
    { key: "audit", icon: ClipboardCheck, alert: pendingCount.value > 0, label: "注册审核与导入", badge: pendingCount.value ? `${pendingCount.value}待审` : "" },
  ];
});

const qrCards = computed(() => {
  if (!qrInfo.value) return [];
  return [
    { title: "📱 观众端扫码加入", qr: qrInfo.value.qrcodes.playQr, url: qrInfo.value.urls.playUrl },
    { title: "📝 报名注册端", qr: qrInfo.value.qrcodes.regQr, url: qrInfo.value.urls.regUrl },
    { title: "🎙️ 主持人手机播控台", qr: qrInfo.value.qrcodes.hostQr, url: qrInfo.value.urls.hostUrl },
  ];
});

function openConfirm(title, description, confirmLabel, fn) {
  modal.title = title;
  modal.description = description;
  modal.confirmLabel = confirmLabel;
  modal.fn = fn;
  modal.open = true;
}

async function runModal() {
  modal.open = false;
  if (modal.fn) await modal.fn();
}

async function doStaffLogin() {
  staffLoading.value = true;
  try {
    const res = await apiFetch("/api/staff/login", {
      method: "POST",
      body: JSON.stringify({ ...staffLoginForm, requiredRole: "admin" }),
    });
    localStorage.setItem(STAFF_TOKEN_KEY, res.token);
    staffUser.value = res.user;
    showToast(`欢迎，${res.user.display_name}`, "success");
    await bootAdminData();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    staffLoading.value = false;
  }
}

function logoutStaff() {
  localStorage.removeItem(STAFF_TOKEN_KEY);
  staffUser.value = null;
  staffLoginForm.password = "";
}

function onLogoClick() {
  logoClicks++;
  if (logoClicks >= 3) {
    logoClicks = 0;
    testMode.value = !testMode.value;
    showToast(testMode.value ? "管理端彩排标识已开启" : "已关闭彩排标识", "warn");
  }
}

async function loadSessionsList() {
  const res = await apiFetch("/api/sessions");
  sessions.value = res.sessions || [];
  if (!sessionId.value && sessions.value.length) {
    sessionId.value = sessions.value[0].id;
  }
}

async function loadSession() {
  if (!sessionId.value) return;
  const [st, qr, regs, conf] = await Promise.all([
    apiFetch(`/api/sessions/${sessionId.value}?role=admin`),
    apiFetch(`/api/sessions/${sessionId.value}/qrcode`),
    apiFetch("/api/registrations"),
    apiFetch(`/api/sessions/${sessionId.value}/conflicts`),
  ]);
  fullState.value = st;
  qrInfo.value = qr;
  registrants.value = regs.registrants || [];
  conflicts.value = conf;
  loadBrandingOnly();

  Object.assign(settingsForm, {
    allow_join: !!st.session.allow_join,
    allow_guest_join: !!st.session.allow_guest_join,
    require_registration_approval: !!st.session.require_registration_approval,
    spotlight_reward_points: st.session.spotlight_reward_points || 0,
    danmaku_min_concurrency: st.session.danmaku_min_concurrency || 3,
    danmaku_max_concurrency: st.session.danmaku_max_concurrency || 8,
    danmaku_cooldown_sec: st.session.danmaku_cooldown_sec ?? 10,
  });
}

async function loadRegistrantsOnly() {
  const regs = await apiFetch("/api/registrations");
  registrants.value = regs.registrants || [];
}

async function loadBrandingOnly() {
  try {
    const res = await apiFetch(`/api/registrations/branding${sessionId.value ? `?session=${sessionId.value}` : ""}`);
    brandingLogo.value = res.event_logo || null;
    if (res.photo_rules) Object.assign(photoRules, res.photo_rules);
  } catch {}
}

// 报名表里照片1 / 照片2 是否必填
async function savePhotoRules() {
  try {
    const res = await apiFetch("/api/registrations/photo-rules", {
      method: "POST",
      body: JSON.stringify({ ...photoRules, sessionId: sessionId.value || "" }),
    });
    Object.assign(photoRules, res.photo_rules);
    showToast("照片设置已保存", "success");
  } catch (e) {
    showToast(e.message, "error");
    loadBrandingOnly();
  }
}

async function bootAdminData() {
  try {
    const h = await apiFetch("/health");
    registrationOnly.value = !!h?.registrationOnly;
  } catch {
    // ignore
  }
  if (registrationOnly.value) {
    activeTab.value = "audit";
    await Promise.all([loadRegistrantsOnly(), loadBrandingOnly()]);
    return;
  }
  await loadSessionsList();
  if (sessionId.value) await loadSession();
}

async function createSession() {
  if (!newSessionName.value.trim()) return showToast("请输入活动名称", "warn");
  const res = await apiFetch("/api/sessions", {
    method: "POST",
    body: JSON.stringify({ name: newSessionName.value.trim(), seedDemo: newSessionSeed.value }),
  });
  showNewSession.value = false;
  await loadSessionsList();
  sessionId.value = res.session.id;
  await loadSession();
  showToast("活动创建成功！", "success");
}

async function saveSettings() {
  await apiFetch(`/api/sessions/${sessionId.value}`, { method: "PATCH", body: JSON.stringify(settingsForm) });
  showToast("活动配置已保存", "success");
}

async function seedTestData() {
  await apiFetch(`/api/sessions/${sessionId.value}/test-mode/seed`, { method: "POST" });
  await loadSession();
  showToast("完整测试数据已生成！", "success");
}

function confirmResetTestData() {
  openConfirm(
    "一键重置测试数据？",
    "将清除本场已有的演练记录、题目进度与虚拟参会人，并重新生成一套全新初始态的完整测试数据。",
    "立即重置",
    async () => {
      await apiFetch(`/api/sessions/${sessionId.value}/test-mode/reset`, { method: "POST" });
      await loadSession();
      showToast("测试数据已一键重置！", "success");
    }
  );
}

async function clearVirtualOnly() {
  await apiFetch(`/api/sessions/${sessionId.value}/test-mode/clear`, {
    method: "POST",
    body: JSON.stringify({ clearAll: false }),
  });
  await loadSession();
  showToast("已清除所有虚拟测试参会人", "warn");
}

function confirmClearAll() {
  openConfirm(
    "彻底清空本场全部测试数据？",
    "将移除本场所有虚拟参会人、节目单、分组、奖品、抽奖轮次与弹幕，恢复为一个干净的新活动场次。",
    "确认清空",
    async () => {
      await apiFetch(`/api/sessions/${sessionId.value}/test-mode/clear`, {
        method: "POST",
        body: JSON.stringify({ clearAll: true }),
      });
      await loadSession();
      showToast("已彻底清空本场测试数据", "warn");
    }
  );
}

async function addGroup() {
  if (!groupForm.name.trim()) return;
  await apiFetch(`/api/sessions/${sessionId.value}/groups`, { method: "POST", body: JSON.stringify(groupForm) });
  groupForm.name = "";
  await loadSession();
  showToast("分组已创建", "success");
}

async function deleteGroup(id) {
  await apiFetch(`/api/sessions/${sessionId.value}/groups/${id}`, { method: "DELETE" });
  await loadSession();
}

async function addDanmakuPreset() {
  if (!dmForm.label.trim()) return;
  await apiFetch(`/api/sessions/${sessionId.value}/danmaku-presets`, { method: "POST", body: JSON.stringify(dmForm) });
  dmForm.label = "";
  await loadSession();
  showToast("弹幕预设已添加", "success");
}

async function deleteDanmakuPreset(id) {
  await apiFetch(`/api/sessions/${sessionId.value}/danmaku-presets/${id}`, { method: "DELETE" });
  await loadSession();
}

function approvalBadge(st) {
  if (st === "approved") return "bg-emerald-500/20 text-emerald-300";
  if (st === "rejected") return "bg-rose-500/20 text-rose-300";
  return "bg-amber-500/20 text-amber-300";
}

function approvalText(st) {
  return { pending: "待审核", approved: "已通过", rejected: "已拒绝" }[st] || st;
}

async function setApproval(id, status) {
  await apiFetch(`/api/registrations/${id}/approval`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
  if (registrationOnly.value) await loadRegistrantsOnly();
  else await loadSession();
  showToast(status === "approved" ? "已审核通过" : "已拒绝该账号参与", status === "approved" ? "success" : "warn");
}

async function exportRegistrants() {
  const bundle = await apiFetch("/api/registrations/export");
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `partylive-registrants-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`已导出 ${bundle.count} 条注册记录（含照片）`, "success");
}

async function importRegistrants(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const res = await apiFetch("/api/registrations/import", {
      method: "POST",
      body: JSON.stringify(parsed),
    });
    if (registrationOnly.value) await loadRegistrantsOnly();
    else await loadSession();
    showToast(`导入完成：成功 ${res.successCount} 条，失败 ${res.failedCount} 条`, "success");
  } catch (err) {
    showToast("导入失败：" + err.message, "error");
  }
}

async function resolveConflict(kind, recordId, acceptConflicting) {
  await apiFetch(`/api/sessions/${sessionId.value}/conflicts/${kind}/${recordId}/resolve`, {
    method: "POST",
    body: JSON.stringify({ acceptConflicting }),
  });
  await loadSession();
  showToast("冲突已处理", "success");
}

onMounted(async () => {
  loadBrandingOnly();
  const savedToken = localStorage.getItem(STAFF_TOKEN_KEY);
  if (savedToken) {
    try {
      const res = await apiFetch(`/api/staff/me?token=${encodeURIComponent(savedToken)}&requiredRole=admin`);
      if (res?.ok && res.user) {
        staffUser.value = res.user;
        await bootAdminData();
        return;
      }
    } catch {
      localStorage.removeItem(STAFF_TOKEN_KEY);
    }
  }
});
</script>
