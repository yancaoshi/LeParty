<template>
  <div class="min-h-screen h-[100dvh] bg-[#0B0F17] text-slate-100 flex flex-col max-w-lg mx-auto border-x border-slate-800/80 shadow-2xl">
    <!-- ==================== HOST ROLE LOGIN GATE ==================== -->
    <div v-if="!staffUser" class="flex-1 flex items-center justify-center p-5">
      <div class="bg-slate-900 border border-slate-800 rounded-2xl w-full p-6 space-y-5 shadow-2xl">
        <div class="text-center space-y-2.5">
          <EventLogo :logo="brandingLogo" class="w-44 h-44 sm:w-48 sm:h-48 mx-auto drop-shadow-[0_10px_28px_rgba(0,0,0,0.55)]" />
          <h1 class="text-xl font-black text-white">乐聚互动 · LeParty 主持人端</h1>
          <p class="text-sm text-slate-400">需要「主持人」或「管理员+主持人」角色账号</p>
        </div>
        <div class="space-y-3.5">
          <input v-model="staffLoginForm.username" placeholder="请输入主持人账号" @keyup.enter="doStaffLogin" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3.5 text-base text-white focus:outline-none focus:border-indigo-500" />
          <input v-model="staffLoginForm.password" type="password" placeholder="密码" @keyup.enter="doStaffLogin" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3.5 text-base text-white focus:outline-none focus:border-indigo-500" />
          <button @click="doStaffLogin" :disabled="staffLoading" class="w-full min-h-[52px] py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-base active:scale-[0.98]">
            {{ staffLoading ? "登录中..." : "进入主持人播控台" }}
          </button>
        </div>
        <AttributionFooter />
      </div>
    </div>

    <template v-else>
    <!-- TOP FIXED STATUS BAR -->
    <header class="shrink-0 px-4 pt-3.5 pb-3 bg-slate-900/95 border-b border-slate-800 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 cursor-pointer select-none" @click="onLogoTap" title="连点 3 次开启彩排测试模式">
          <img :src="withBase('/shared/assets/icons/icon-192.png')" alt="LeParty 乐聚互动" class="w-8 h-8 shrink-0" />
          <span class="text-sm font-bold text-slate-200">{{ staffUser.display_name }}</span>
          <span v-if="testMode" class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold">彩排</span>
        </div>
        <div class="flex items-center gap-1.5">
          <a v-if="staffUser.linked_registrant_id && sessionId" :href="withBase(`/play/?session=${sessionId}`)" target="_blank" class="px-2 py-0.5 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[10px] font-bold">参会端</a>
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border" :class="statusPillClass">
            {{ statusPillText }}
          </span>
          <button @click="logoutStaff" class="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-400 text-[10px] font-bold">退出</button>
        </div>
      </div>

      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="text-base font-extrabold text-white truncate">
            {{ currentStage ? currentStage.title : (session?.name || "待机中") }}
          </div>
          <div class="text-xs text-slate-400">
            <span v-if="currentStage">
              阶段 {{ currentStageIndex + 1 }} / {{ stages.length }} · {{ stageTypeLabel(currentStage) }}
              <span v-if="currentStage.round_no > 1" class="ml-1 text-emerald-400 font-bold">· 第 {{ currentStage.round_no }} 局</span>
            </span>
            <span v-else>共 {{ stages.length }} 个阶段 · 在线 {{ participants.length }} 人</span>
            <span v-if="countdownSec > 0 && currentStage?.status === 'open'" class="ml-2 text-amber-400 font-bold">⏱ {{ countdownSec }}s</span>
          </div>
        </div>
        <button
          @click="cycleDanmakuMode"
          class="shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-indigo-300 border border-slate-700 whitespace-nowrap"
        >
          {{ danmakuLabel }}
        </button>
      </div>
    </header>

    <!-- MIDDLE SCROLLABLE WORKSPACE -->
    <main class="flex-1 overflow-y-auto p-3.5 space-y-3.5">
      <div v-if="!sessionId" class="p-6 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-2">
        <div class="text-sm font-bold text-rose-400">未检测到活动 Session</div>
        <div class="text-xs text-slate-400">请先前往 <a :href="withBase('/admin/')" class="text-indigo-400 underline">管理端</a> 创建活动</div>
      </div>

      <template v-else>
        <!-- Quick Screen View & Leaderboard Controls -->
        <div class="grid grid-cols-4 gap-1.5">
          <button
            @click="setScreenView('standby')"
            class="py-2 rounded-xl text-xs font-bold border whitespace-nowrap transition"
            :class="session?.screen_view_override === 'standby' ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-900 border-slate-800 text-slate-300'"
          >待机</button>
          <button
            @click="setScreenView('qrcode')"
            class="py-2 rounded-xl text-xs font-bold border whitespace-nowrap transition"
            :class="session?.screen_view_override === 'qrcode' ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-900 border-slate-800 text-slate-300'"
          >扫码</button>
          <button
            @click="setScreenView('leaderboard')"
            class="py-2 rounded-xl text-xs font-bold border whitespace-nowrap transition"
            :class="session?.screen_view_override === 'leaderboard' ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-900 border-slate-800 text-slate-300'"
          >榜单</button>
          <button
            @click="toggleLeaderboardMode"
            class="py-2 rounded-xl text-xs font-bold border bg-slate-900 border-slate-800 text-amber-300 whitespace-nowrap"
          >{{ session?.leaderboard_mode === "grouped" ? "分组榜" : "个人榜" }}</button>
        </div>

        <!-- 待机画面：开始任何环节后自动切走 -->
        <div class="grid grid-cols-3 gap-1.5 items-center text-xs">
          <span class="font-bold text-slate-400 text-center">待机画面</span>
          <button
            v-for="m in [['title', '大标题'], ['fire', '火焰拼字'], ['finale', '星轨拼字'], ['bonfire', '篝火星空'], ['balloons', '气球升空']]"
            :key="m[0]"
            @click="setAmbient(m[0])"
            class="py-2 rounded-xl font-bold border"
            :class="ambientMode === m[0] ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-900 border-slate-800 text-slate-300'"
          >{{ m[1] }}</button>
        </div>

        <!-- 篝火：开始添柴后大家点手机，热度满了自动升空 -->
        <div v-if="ambientMode === 'bonfire'" class="space-y-1.5 text-xs">
          <div class="grid grid-cols-3 gap-1.5">
            <button @click="campfireControl('open')" class="py-2.5 rounded-xl font-bold bg-amber-600 text-white">🔥 开始添柴</button>
            <button @click="campfireControl('launch')" class="py-2.5 rounded-xl font-bold bg-indigo-600 text-white">✨ 立即升空</button>
            <button @click="campfireControl('reset')" class="py-2.5 rounded-xl font-bold border bg-slate-900 border-slate-800 text-slate-300">重新燃起</button>
          </div>
          <div class="flex items-center gap-2 px-1">
            <span class="text-slate-400 whitespace-nowrap">火势 {{ campfire.percent }}%</span>
            <input
              type="range" min="0" max="100" :value="campfire.percent" :disabled="campfire.status !== 'gathering'"
              @change="campfireControl('set', Number($event.target.value))"
              class="flex-1 accent-amber-500 disabled:opacity-40" aria-label="火势进度"
            />
            <span class="text-slate-500 whitespace-nowrap">{{ { idle: "未开始", gathering: `添柴中 ${campfire.taps} 次`, launched: "已升空" }[campfire.status] }}</span>
          </div>
        </div>

        <!-- Stage Playlist Strip (Read-only selector, no editing per ARCHITECTURE.md §13) -->
        <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-3">
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs font-bold text-slate-300">节目单</span>
            <span class="text-[11px] text-slate-500">点击切换当前阶段</span>
          </div>
          <div class="flex gap-2 overflow-x-auto pb-1">
            <button
              v-for="(st, idx) in stages"
              :key="st.id"
              @click="selectStage(st.id)"
              class="shrink-0 px-3 py-2 rounded-xl border text-left transition max-w-[175px]"
              :class="currentStage?.id === st.id
                ? 'bg-indigo-600/25 border-indigo-400 text-white'
                : 'bg-slate-800/70 border-slate-700/70 text-slate-300'"
            >
              <div class="text-[10px] font-bold flex items-center justify-between gap-2">
                <span class="text-slate-400">#{{ idx + 1 }} {{ stageShortType(st) }}</span>
                <span v-if="st.finalized" class="text-amber-300">🔒</span>
                <span v-else-if="st.status === 'settled'" class="text-emerald-400">✓</span>
              </div>
              <div class="text-xs font-bold truncate mt-0.5">{{ st.title }}</div>
            </button>
          </div>
        </div>

        <!-- 限时配对：开始前设置 -->
        <div v-if="currentStage?.type === 'game' && currentStage.game_subtype === 'match_classic'" class="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 space-y-3">
          <div class="flex items-center justify-between text-xs">
            <span class="font-bold text-slate-200">游戏设置</span>
            <span :class="matchEditable ? 'text-slate-500' : 'text-amber-300'">{{ matchEditable ? "下一局开始前可修改" : matchRunning ? `进行中 · 剩余 ${countdownSec} 秒` : "本局已开始，重置后可修改" }}</span>
          </div>
          <div class="grid grid-cols-4 gap-2">
            <button
              v-for="lv in MATCH_PRESETS"
              :key="lv.pairs"
              :disabled="!matchEditable"
              @click="saveMatchConfig({ pairs: lv.pairs, timeLimitSec: lv.seconds })"
              class="py-2 rounded-xl border text-xs font-bold disabled:opacity-50"
              :class="matchPreset(currentStage.group_count).pairs === lv.pairs ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'"
            >{{ lv.pairs }} 对<span class="block text-[10px] font-normal opacity-70">{{ lv.seconds }} 秒</span></button>
          </div>
          <label class="block text-xs text-slate-400">游戏时长（秒）
            <input type="number" min="10" max="900" :disabled="!matchEditable" :value="currentStage.time_limit_sec" @change="saveMatchConfig({ timeLimitSec: $event.target.value })" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white disabled:opacity-50" />
          </label>
          <div class="text-[11px] text-slate-500">每消除一对 {{ currentStage.points }} 分，最高 {{ currentStage.score_cap }} 分（分值由管理员设置）</div>
        </div>

        <!-- 题目音频：从大屏（现场音响）播放 -->
        <div v-if="currentStage?.audio_url && ['ready', 'open', 'closed'].includes(currentStage.status)" class="bg-slate-900/90 border border-amber-500/40 rounded-2xl p-3.5 space-y-2.5">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="font-bold text-slate-200">题目音频</span>
            <span :class="['blocked', 'error', 'offline'].includes(audioState) ? 'text-rose-300 font-bold' : 'text-slate-400'">{{ AUDIO_STATUS[audioState] || "" }}</span>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" @click="controlAudio(audioState === 'playing' ? 'pause' : 'play')" class="min-h-12 rounded-xl bg-amber-500 text-slate-950 text-sm font-black active:scale-[0.98]">
              {{ audioState === "playing" ? "暂停" : audioState === "paused" ? "继续播放" : "播放音频" }}
            </button>
            <button type="button" @click="controlAudio('restart')" class="min-h-12 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-sm font-bold active:scale-[0.98]">从头播放</button>
          </div>
          <div v-if="currentStage.status === 'ready'" class="text-xs text-slate-400">可以先放音频，放完再点「开始」计时。</div>
        </div>

        <!-- Live Completion Dot Grid (per UI-REQUIREMENTS.md §3 & partyliveui.html) -->
        <div v-if="currentStage && currentStage.type !== 'content' && currentStage.type !== 'lottery'" class="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5">
          <div class="flex items-center justify-between mb-2.5">
            <span class="text-xs font-bold text-slate-200">
              {{ currentStage.game_subtype === "match_photo_duel" ? "已解出配对" : "作答 / 完成进度" }}
            </span>
            <span class="text-sm font-black text-emerald-400">
              <template v-if="currentStage.game_subtype === 'match_photo_duel'">
                {{ stageProgress?.solvedCount ?? 0 }} / {{ stageProgress?.totalPairs ?? 0 }} 对
              </template>
              <template v-else>
                {{ stageProgress?.completedCount ?? 0 }} / {{ participants.length }} 人
              </template>
            </span>
          </div>
          <div v-if="currentStage.game_subtype !== 'match_photo_duel'" class="grid grid-cols-10 gap-1.5">
            <span
              v-for="p in participants"
              :key="p.id"
              :title="p.nickname"
              class="w-3.5 h-3.5 rounded-full mx-auto transition-all"
              :class="completedSet.has(p.id)
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)] scale-110'
                : 'bg-slate-700'"
            ></span>
          </div>
          <div v-if="currentStage.game_subtype !== 'match_photo_duel'" class="mt-2.5 flex items-center justify-between text-[11px] text-slate-400">
            <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-emerald-400 inline-block"></span> 已完成 {{ stageProgress?.completedCount ?? 0 }}</span>
            <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-slate-600 inline-block"></span> 剩余 {{ Math.max(0, participants.length - (stageProgress?.completedCount ?? 0)) }} 人</span>
          </div>
        </div>

        <!-- Repeatable Stage: Play Another Round Button (keeps prior scores!) -->
        <div
          v-if="currentStage?.repeatable && !currentStage.finalized && ['closed', 'settled'].includes(currentStage.status)"
          class="bg-emerald-500/10 border border-emerald-500/40 rounded-2xl p-3 flex items-center justify-between gap-3"
        >
          <div class="text-xs text-emerald-200">
            <div class="font-bold">可重复游玩环节（当前第 {{ currentStage.round_no || 1 }} 局）</div>
            <div class="text-[11px] text-emerald-300/80">开启新一局不会清空上一局已发积分</div>
          </div>
          <button
            @click="hostReplay"
            class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black whitespace-nowrap active:scale-95 transition"
          >
            🔄 再来一局
          </button>
        </div>

        <!-- Quick Subjective Host Scoring (Auto-expanded ONLY on host_award stages; collapsible otherwise) -->
        <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 space-y-2.5">
          <button
            type="button"
            @click="manualAwardOpen = !manualAwardOpen"
            class="w-full flex items-center justify-between gap-2 text-left"
          >
            <span class="text-xs font-bold text-slate-200">
              {{ isHostAwardStage ? "🎤 序号快速定位加分（当前为现场抢答题）" : "➕ 临时手动加分（按序号定位）" }}
            </span>
            <span class="text-[11px] text-amber-300 font-bold shrink-0">
              {{ showManualAward ? "收起 ▴" : "展开 ▾" }}
            </span>
          </button>
          <template v-if="showManualAward">
          <div class="text-[11px] text-amber-300 font-bold truncate">
            当前选中：{{ selectedPerson ? `#${selectedPerson.seq_no || "?"} ${selectedPerson.nickname}${selectedPerson.employee_no ? ` (${selectedPerson.employee_no})` : ""}` : "未选中" }}
          </div>
          <!-- Sequential key quick jump input -->
          <div class="flex gap-2">
            <input
              v-model="quickSearch"
              inputmode="search"
              placeholder="输入序号(如 3)、工号或姓名快速定位..."
              @input="onQuickSearch"
              class="flex-1 bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
            />
            <button v-if="quickSearch" @click="quickSearch = ''" class="px-2.5 rounded-xl bg-slate-800 text-slate-400 text-xs">清除</button>
          </div>
          <div class="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              v-for="p in filteredActiveParticipants"
              :key="p.id"
              @click="selectedPersonId = p.id"
              class="px-2.5 py-1.5 rounded-full text-xs font-bold shrink-0 flex items-center gap-1 transition"
              :class="selectedPersonId === p.id ? 'bg-indigo-600 text-white shadow' : 'bg-slate-800 text-slate-300'"
            >
              <span class="text-amber-300 font-mono">#{{ p.seq_no || "-" }}</span>
              <span>{{ p.nickname }}</span>
              <span v-if="p.employee_no" class="text-[10px] opacity-75 font-mono">{{ p.employee_no }}</span>
            </button>
          </div>
          <div class="grid grid-cols-4 gap-2">
            <button v-for="pts in [5, 10, 20, 30]" :key="pts" @click="quickAward(pts)" class="py-2.5 rounded-xl bg-slate-800 hover:bg-indigo-600 active:scale-95 text-white font-black text-sm transition whitespace-nowrap">
              +{{ pts }}
            </button>
          </div>
          </template>
        </div>

        <!-- Lottery Free-Pick Panel (LOTTERY.md §1: Host picks any round on the spot!) -->
        <div v-if="lotteryRounds.length" class="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-rose-300">🎁 现场自由选奖抽奖</span>
            <span v-if="activeLotteryRound" class="text-[11px] text-amber-300 font-bold">
              余 {{ activeLotteryRound.remaining_quota }} 名 · 池 {{ activeLotteryRound.candidate_pool?.length || 0 }} 人
            </span>
          </div>
          <div class="flex gap-1.5 overflow-x-auto pb-1">
            <button
              v-for="r in lotteryRounds"
              :key="r.id"
              @click="selectLotteryRound(r.id)"
              class="shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border transition"
              :class="activeLotteryRound?.id === r.id ? 'bg-rose-600/30 border-rose-400 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'"
            >
              {{ r.title }} ({{ r.remaining_quota }}/{{ r.target_winner_count }})
            </button>
          </div>
        </div>

        <!-- High-Impact Actions (Strong Confirmation Modals) -->
        <div class="grid grid-cols-2 gap-2.5">
          <button
            @click="confirmSpotlight"
            class="py-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 font-black text-sm hover:bg-amber-500/25 active:scale-95 transition whitespace-nowrap"
          >
            随机点名
          </button>
          <button
            @click="confirmLotteryDraw"
            class="py-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 font-black text-sm hover:bg-rose-500/25 active:scale-95 transition whitespace-nowrap"
          >
            发起抽奖
          </button>
        </div>
        <button
          v-if="activeLotteryRound?.spin_style === 'ball_machine'"
          @click="openLotteryGate"
          class="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-base active:scale-95 transition"
        >
          摇奖机开闸（大屏搅拌中时，每点一次放一个球）
        </button>

        <!-- Finalize Lock + Top 10 Compact Board (fixed Top 10 on mobile per ARCHITECTURE.md §7) -->
        <div v-if="currentStage?.status === 'settled' && !currentStage.finalized" class="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3 flex items-center justify-between gap-3">
          <div class="text-xs text-amber-200">已结算（仍接受弱网补传）</div>
          <button @click="confirmFinalize" class="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black whitespace-nowrap">
            最终锁定
          </button>
        </div>

        <!-- Top 10 Leaderboard (Mobile Compact) -->
        <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-slate-300">实时 Top 10</span>
            <span class="text-[11px] text-slate-500">仅展示前 10 名</span>
          </div>
          <div class="space-y-1.5">
            <div
              v-for="p in leaderboardTop10"
              :key="p.id"
              class="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-800/60 text-xs"
            >
              <div class="flex items-center gap-2 min-w-0">
                <span class="w-5 font-black text-amber-400">#{{ p.rank }}</span>
                <span class="truncate font-semibold text-white">{{ p.nickname }}</span>
              </div>
              <span class="font-black text-emerald-400">{{ p.total_score }}</span>
            </div>
          </div>
        </div>

        <!-- Rehearsal Test Mode Drawer -->
        <div v-if="testMode" class="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-3.5 space-y-2">
          <div class="text-xs font-bold text-amber-300">🧪 彩排测试工具</div>
          <div class="grid grid-cols-2 gap-2">
            <button @click="seedDemo" class="py-2 rounded-xl bg-slate-800 text-amber-200 text-xs font-bold whitespace-nowrap">生成演练数据</button>
            <button @click="resetCurrentStage" class="py-2 rounded-xl bg-slate-800 text-sky-200 text-xs font-bold whitespace-nowrap">重置本阶段</button>
            <button @click="undoLastLotteryDraw" :disabled="!activeLotteryRound?.draws?.length" class="py-2 rounded-xl bg-slate-800 text-amber-300 text-xs font-bold whitespace-nowrap disabled:opacity-40">撤回上一抽</button>
            <button @click="resetCurrentLottery" class="py-2 rounded-xl bg-slate-800 text-rose-200 text-xs font-bold whitespace-nowrap">重置抽奖</button>
          </div>
        </div>
      </template>
    </main>

    <!-- BOTTOM FIXED THUMB-ZONE ACTION BAR (Large 52px touch targets + iOS safe area) -->
    <footer class="shrink-0 px-3 pt-3 safe-bottom bg-slate-900/95 border-t border-slate-800 grid grid-cols-4 gap-2">
      <button
        @click="hostStart"
        :disabled="!currentStage || currentStage.finalized"
        class="min-h-[52px] py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-white font-black text-base whitespace-nowrap active:scale-95 transition"
      >开始</button>
      <button
        @click="hostClose"
        :disabled="!currentStage || currentStage.status !== 'open'"
        class="min-h-[52px] py-3.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-35 text-white font-black text-base whitespace-nowrap active:scale-95 transition"
      >结束</button>
      <button
        @click="hostSettle"
        :disabled="!currentStage || !['open', 'closed', 'settled', 'ready'].includes(currentStage.status)"
        class="min-h-[52px] py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-35 text-white font-black text-base whitespace-nowrap active:scale-95 transition"
      >结算</button>
      <button
        @click="hostNext"
        :disabled="!stages.length"
        class="min-h-[52px] py-3.5 rounded-xl bg-slate-700 hover:bg-slate-600 disabled:opacity-35 text-white font-black text-base whitespace-nowrap active:scale-95 transition"
      >下一项</button>
    </footer>
    </template>

    <ConfirmModal
      :open="modal.open"
      :title="modal.title"
      :description="modal.description"
      :confirm-label="modal.confirmLabel"
      @cancel="modal.open = false"
      @confirm="runModalAction"
    />

    <!-- 主持人现场指定/填写本题答案后结算 -->
    <div v-if="liveAnswerModal.open" class="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div class="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 shadow-2xl">
        <div>
          <h3 class="text-lg font-black text-white">请确认本题正确答案并结算</h3>
          <p class="text-xs text-slate-400 mt-1">{{ currentStage?.title }}</p>
        </div>

        <div v-if="currentStage?.question_type === 'choice'" class="space-y-2">
          <button
            v-for="opt in (currentStage?.options || [])"
            :key="opt.id"
            type="button"
            @click="liveAnswerModal.choiceId = opt.id"
            class="w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition"
            :class="liveAnswerModal.choiceId === opt.id
              ? 'bg-emerald-600/25 border-emerald-400 text-white'
              : 'bg-slate-950 border-slate-700 text-slate-200 hover:border-slate-500'"
          >
            <span class="w-7 h-7 rounded-lg flex items-center justify-center font-black shrink-0"
              :class="liveAnswerModal.choiceId === opt.id ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-amber-300'"
            >{{ opt.id }}</span>
            <span class="font-bold">{{ opt.label }}</span>
          </button>
        </div>

        <div v-else-if="currentStage?.question_type === 'fill_in_blank'" class="space-y-2">
          <label class="text-xs text-slate-400 block">输入正确答案（多个等价答案用逗号或 / 分隔）</label>
          <input
            v-model="liveAnswerModal.fillText"
            type="text"
            placeholder="例如：北京, 北京市"
            @keyup.enter="confirmLiveAnswerSettle"
            class="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-base text-white focus:outline-none focus:border-emerald-400"
          />
        </div>

        <div class="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            @click="liveAnswerModal.open = false"
            class="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
          >取消</button>
          <button
            type="button"
            @click="confirmLiveAnswerSettle"
            class="py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black"
          >确认并结算</button>
        </div>
      </div>
    </div>

    <ToastContainer />
  </div>
</template>

<script setup>
import { MATCH_PRESETS, matchPreset } from "@shared/matchGame.js";
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { apiFetch, createSocket, emitAck, resolveSessionId } from "@shared/socket.js";
import { showToast } from "@shared/toast.js";
import ToastContainer from "@shared/components/ToastContainer.vue";
import EventLogo from "@shared/components/EventLogo.vue";
import AttributionFooter from "@shared/components/AttributionFooter.vue";
import ConfirmModal from "@shared/components/ConfirmModal.vue";
import { withBase } from "@shared/basePath.js";

const HOST_TOKEN_KEY = "partylive:staff:host:token";

const staffUser = ref(null);
const staffLoading = ref(false);
const staffLoginForm = reactive({ username: "", password: "" });
const brandingLogo = ref(null);

const sessionId = ref(null);
const session = ref(null);
const stages = ref([]);
const currentStage = ref(null);
const stageProgress = ref(null);
const participants = ref([]);
const leaderboard = ref({ individual: [], grouped: [] });
const lotteryRounds = ref([]);
const selectedLotteryRoundId = ref(null);
const selectedPersonId = ref(null);
const quickSearch = ref("");
const countdownSec = ref(0);
const testMode = ref(false);
const manualAwardOpen = ref(false);
let logoClicks = 0;
let socket = null;
let timer = null;

const modal = reactive({ open: false, title: "", description: "", confirmLabel: "确认", fn: null });

const currentStageIndex = computed(() => stages.value.findIndex((s) => s.id === currentStage.value?.id));
const isHostAwardStage = computed(
  () =>
    currentStage.value?.type === "question" &&
    currentStage.value?.question_type === "subjective" &&
    currentStage.value?.scoring_mode === "host_award"
);
const showManualAward = computed(() => isHostAwardStage.value || manualAwardOpen.value);
const completedSet = computed(() => new Set(stageProgress.value?.completedParticipantIds || []));
const leaderboardTop10 = computed(() => (leaderboard.value?.individual || []).slice(0, 10));
const activeParticipants = computed(() => participants.value.filter((p) => p.status !== "inactive" && p.status !== "banned"));
const filteredActiveParticipants = computed(() => {
  const q = quickSearch.value.trim().toLowerCase();
  if (!q) return activeParticipants.value;
  return activeParticipants.value.filter(
    (p) =>
      String(p.seq_no || "") === q ||
      String(p.seq_no || "").includes(q) ||
      (p.employee_no || "").toLowerCase().includes(q) ||
      (p.nickname || "").toLowerCase().includes(q)
  );
});
const selectedPerson = computed(() => participants.value.find((p) => p.id === selectedPersonId.value) || null);
const activeLotteryRound = computed(() => lotteryRounds.value.find((r) => r.id === selectedLotteryRoundId.value) || lotteryRounds.value[0] || null);

function onQuickSearch() {
  const q = quickSearch.value.trim();
  if (!q) return;
  const exactSeq = activeParticipants.value.find((p) => String(p.seq_no) === q);
  if (exactSeq) {
    selectedPersonId.value = exactSeq.id;
    return;
  }
  if (filteredActiveParticipants.value.length > 0) {
    selectedPersonId.value = filteredActiveParticipants.value[0].id;
  }
}

const statusPillText = computed(() => {
  if (!currentStage.value) return "待机 · STANDBY";
  if (currentStage.value.finalized) return "已锁定 · FINAL";
  return {
    idle: "未开始 · IDLE",
    ready: "就绪 · READY",
    open: "进行中 · OPEN",
    closed: "已封盘 · CLOSED",
    settled: "已结算 · SETTLED",
  }[currentStage.value.status] || currentStage.value.status;
});

const statusPillClass = computed(() => {
  if (!currentStage.value) return "bg-slate-800 text-slate-300 border-slate-700";
  if (currentStage.value.finalized) return "bg-purple-500/20 text-purple-300 border-purple-500/40";
  return {
    idle: "bg-slate-800 text-slate-300 border-slate-700",
    ready: "bg-sky-500/20 text-sky-300 border-sky-500/40",
    open: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
    closed: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    settled: "bg-indigo-500/20 text-indigo-300 border-indigo-500/40",
  }[currentStage.value.status] || "bg-slate-800 text-slate-300 border-slate-700";
});

const danmakuLabel = computed(() => {
  const m = session.value?.danmaku_display_mode || "half_screen";
  return { off: "弹幕: 关", half_screen: "弹幕: 半屏", full_screen: "弹幕: 全屏" }[m] || "弹幕: 半屏";
});

function stageTypeLabel(st) {
  if (st.type === "content") return st.content_mode === "html5_game" ? "H5小游戏" : "图片轮播";
  if (st.type === "lottery") return "幸运抽奖";
  if (st.type === "game") return st.game_subtype === "match_photo_duel" ? "照片抢答" : "限时配对";
  if (st.question_type === "subjective") return st.scoring_mode === "audience_vote" ? "观众投票" : "现场加分";
  if (st.question_type === "majority_choice") return "多数派题";
  if (st.question_type === "mutual_pick") return "心有灵犀";
  return st.question_type === "fill_in_blank" ? "填空题" : "选择题";
}

function stageShortType(st) {
  if (st.type === "question" && st.question_type === "majority_choice") return "多数派";
  if (st.type === "question" && st.question_type === "mutual_pick") return "灵犀";
  return { content: "展示", question: "答题", game: "游戏", lottery: "抽奖" }[st.type] || st.type;
}

const matchRunning = computed(() => currentStage.value?.status === "open");
const matchEditable = computed(() => ["idle", "ready", "settled"].includes(currentStage.value?.status) && !currentStage.value?.finalized);

async function saveMatchConfig(patch) {
  const st = currentStage.value;
  const resp = await emitAck(socket, "game:config", {
    sessionId: sessionId.value,
    stageId: st.id,
    pairs: matchPreset(st.group_count).pairs,
    timeLimitSec: st.time_limit_sec,
    ...patch,
  });
  showToast(resp?.ok ? "设置已保存" : resp?.error || "保存失败", resp?.ok ? "success" : "error");
}

function syncCountdown() {
  if (timer) clearInterval(timer);
  const st = currentStage.value;
  if (!st || st.status !== "open" || !st.opened_at || !st.time_limit_sec) {
    countdownSec.value = 0;
    return;
  }
  const tick = () => {
    const el = (Date.now() - Date.parse(st.opened_at)) / 1000;
    countdownSec.value = Math.max(0, Math.ceil(st.time_limit_sec - el));
  };
  tick();
  timer = setInterval(tick, 400);
}

function hydrate(data) {
  if (!data) return;
  if (data.session) session.value = data.session;
  if (data.stages) stages.value = data.stages;
  if (data.currentStage !== undefined) currentStage.value = data.currentStage;
  if (data.stageProgress !== undefined) stageProgress.value = data.stageProgress;
  if (data.participants) {
    participants.value = data.participants;
    if (!selectedPersonId.value && data.participants.length) selectedPersonId.value = data.participants[0].id;
  }
  if (data.leaderboard) leaderboard.value = data.leaderboard;
  if (data.lotteryRounds) {
    lotteryRounds.value = data.lotteryRounds;
    if (!selectedLotteryRoundId.value && data.lotteryRounds.length) {
      selectedLotteryRoundId.value = data.session?.current_lottery_round_id || data.lotteryRounds[0].id;
    }
  }
  syncCountdown();
}

function openConfirm(title, description, confirmLabel, fn) {
  modal.title = title;
  modal.description = description;
  modal.confirmLabel = confirmLabel;
  modal.fn = fn;
  modal.open = true;
}

async function runModalAction() {
  modal.open = false;
  if (modal.fn) await modal.fn();
}

function onLogoTap() {
  logoClicks++;
  if (logoClicks >= 3) {
    logoClicks = 0;
    testMode.value = !testMode.value;
    showToast(testMode.value ? "彩排测试模式已开启" : "已退出彩排测试模式", "warn");
  }
}

async function selectStage(stageId) {
  const resp = await emitAck(socket, "stage:select", { sessionId: sessionId.value, stageId });
  if (!resp?.ok) return showToast(resp?.error || "切换失败", "error");
  showToast("已切换当前阶段", "success");
}

async function hostStart() {
  if (!currentStage.value) return;
  const resp = await emitAck(socket, "stage:open", { sessionId: sessionId.value, stageId: currentStage.value.id });
  if (!resp?.ok) return showToast(resp?.error || "开始失败", "error");
  showToast("已开始", "success");
}

async function hostClose() {
  if (!currentStage.value) return;
  const resp = await emitAck(socket, "stage:close", { sessionId: sessionId.value, stageId: currentStage.value.id });
  if (!resp?.ok) return showToast(resp?.error || "结束失败", "error");
  showToast("已截止作答", "warn");
}

const liveAnswerModal = reactive({ open: false, choiceId: "", fillText: "" });

function needsLiveAnswer(stage) {
  return stage?.type === "question" && (stage.question_type === "choice" || stage.question_type === "fill_in_blank");
}

function hasStageAnswer(stage) {
  if (!stage) return false;
  const raw = String(stage.correct_answer ?? "").trim();
  if (!raw) return false;
  if (stage.question_type === "fill_in_blank") {
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.some((s) => String(s || "").trim()) : Boolean(String(arr || "").trim());
    } catch {
      return raw.split(/[,，|\/]/).some((s) => s.trim());
    }
  }
  return true;
}

function openLiveAnswerModal(stage) {
  liveAnswerModal.choiceId = stage?.question_type === "choice" ? String(stage.correct_answer || "") : "";
  if (stage?.question_type === "fill_in_blank") {
    try {
      const arr = JSON.parse(String(stage.correct_answer || "[]"));
      liveAnswerModal.fillText = Array.isArray(arr) ? arr.join(", ") : String(arr || "");
    } catch {
      liveAnswerModal.fillText = String(stage.correct_answer || "");
    }
  } else {
    liveAnswerModal.fillText = "";
  }
  liveAnswerModal.open = true;
}

async function confirmLiveAnswerSettle() {
  const stage = currentStage.value;
  if (!stage) return;
  let answer = null;
  if (stage.question_type === "choice") {
    if (!liveAnswerModal.choiceId) return showToast("请先选择一个正确选项", "warn");
    answer = liveAnswerModal.choiceId;
  } else if (stage.question_type === "fill_in_blank") {
    const list = liveAnswerModal.fillText.split(/[,，|\/]/).map((s) => s.trim()).filter(Boolean);
    if (!list.length) return showToast("请输入至少一个正确答案", "warn");
    answer = list;
  }
  const resp = await emitAck(socket, "stage:settle", {
    sessionId: sessionId.value,
    stageId: stage.id,
    correctAnswer: answer,
  });
  if (!resp?.ok) return showToast(resp?.error === "answer_required" ? "请先填写/选择本题答案再结算" : (resp?.error || "结算失败"), "error");
  liveAnswerModal.open = false;
  showToast("已保存答案并完成结算广播", "success");
}

async function hostSettle() {
  if (!currentStage.value) return;
  if (needsLiveAnswer(currentStage.value) && !hasStageAnswer(currentStage.value)) {
    openLiveAnswerModal(currentStage.value);
    return;
  }
  const resp = await emitAck(socket, "stage:settle", { sessionId: sessionId.value, stageId: currentStage.value.id });
  if (resp?.error === "answer_required") {
    openLiveAnswerModal(currentStage.value);
    return;
  }
  if (!resp?.ok) return showToast(resp?.error || "结算失败", "error");
  showToast("已结算并广播大屏", "success");
}

async function hostReplay() {
  if (!currentStage.value) return;
  const resp = await emitAck(socket, "stage:replay", { sessionId: sessionId.value, stageId: currentStage.value.id });
  if (!resp?.ok) return showToast(resp?.error || "开启新一局失败", "error");
  showToast(`已开启第 ${resp.roundNo || 2} 局！`, "success");
}

async function hostNext() {
  if (!stages.value.length) return;
  const nextIdx = (currentStageIndex.value + 1) % stages.value.length;
  await selectStage(stages.value[nextIdx].id);
}

/** 确保大屏停在待机画面（setScreenView 是开关式的，已在待机时不能再点） */
function showStandby() {
  if (session.value?.screen_view_override !== "standby") setScreenView("standby");
}

async function setScreenView(view) {
  const next = session.value?.screen_view_override === view ? "" : view;
  const resp = await emitAck(socket, "screen:view", { sessionId: sessionId.value, view: next });
  if (resp?.ok) {
    if (session.value) session.value.screen_view_override = next;
    showToast(next ? `大屏已切至 ${view}` : "已恢复阶段展示", "info");
  }
}

async function toggleLeaderboardMode() {
  const next = session.value?.leaderboard_mode === "grouped" ? "individual" : "grouped";
  const resp = await emitAck(socket, "leaderboard:mode", { sessionId: sessionId.value, mode: next });
  if (resp?.ok) showToast(next === "grouped" ? "已切换分组对抗榜" : "已切换个人总榜", "success");
}

async function cycleDanmakuMode() {
  const cur = session.value?.danmaku_display_mode || "half_screen";
  const next = cur === "half_screen" ? "full_screen" : cur === "full_screen" ? "off" : "half_screen";
  const resp = await emitAck(socket, "danmaku:display_mode", { sessionId: sessionId.value, mode: next });
  if (resp?.ok) showToast(`弹幕模式：${next}`, "info");
}

async function quickAward(points) {
  if (!selectedPersonId.value) return showToast("请先选择观众", "warn");
  const resp = await emitAck(socket, "subjective:host_award", {
    sessionId: sessionId.value,
    stageId: currentStage.value?.id || null,
    participantId: selectedPersonId.value,
    points,
  });
  if (!resp?.ok) return showToast(resp?.error || "加分失败", "error");
  showToast(`已为 ${resp.participant.nickname} 加 +${points} 分`, "success");
}

async function selectLotteryRound(roundId) {
  selectedLotteryRoundId.value = roundId;
  const resp = await emitAck(socket, "lottery:select_round", { sessionId: sessionId.value, lotteryRoundId: roundId });
  if (resp?.ok) showToast(`大屏已切换至「${resp.round.title}」`, "success");
}

function confirmSpotlight() {
  openConfirm("确认发起随机点名？", "将在大屏端公平随机抽取一名现场同学并高亮显示。", "立即点名", async () => {
    const resp = await emitAck(socket, "spotlight:pick", { sessionId: sessionId.value });
    if (!resp?.ok) return showToast(resp?.error || "点名失败", "error");
    showToast(`抽中：${resp.participant.avatar} ${resp.participant.nickname}`, "success");
  });
}

// 题目音频：指令发给大屏，状态由大屏回报
const audioState = ref("");
const AUDIO_STATUS = {
  loading: "大屏加载中…", ready: "已就绪", playing: "正在播放", paused: "已暂停", ended: "播放完毕",
  blocked: "大屏还不能出声，请在大屏电脑上点一下画面，再播放", error: "音频打不开，请检查文件", offline: "大屏没有响应，请确认大屏已打开",
};
let audioTimer = null;
function controlAudio(action) {
  if (!currentStage.value?.audio_url) return;
  clearTimeout(audioTimer);
  audioTimer = setTimeout(() => (audioState.value = "offline"), 3000);
  socket.emit("stage:media", { sessionId: sessionId.value, stageId: currentStage.value.id, action });
}
watch(() => currentStage.value?.id, () => {
  audioState.value = "";
  clearTimeout(audioTimer);
  if (currentStage.value?.audio_url) setTimeout(() => controlAudio("status"), 600);
});

const ambientMode = ref("title");
watch(sessionId, async (id) => {
  if (!id) return;
  try {
    ambientMode.value = (await apiFetch(`/api/sessions/${id}/ambient`)).config.mode;
  } catch { /* 忽略 */ }
}, { immediate: true });

async function setAmbient(mode) {
  const resp = await emitAck(socket, "screen:ambient", { sessionId: sessionId.value, mode });
  if (!resp?.ok) return showToast("切换失败", "error");
  ambientMode.value = mode;
  showStandby();
}

const campfire = ref({ status: "idle", percent: 0, taps: 0 });
function campfireControl(action, percent) {
  if (action === "open") showStandby();
  socket.emit("campfire:control", { sessionId: sessionId.value, action, percent }, (resp) => {
    if (resp?.ok) campfire.value = { status: resp.status, percent: resp.percent, taps: resp.taps };
  });
}

function openLotteryGate() {
  socket.emit("lottery:open_gate", { sessionId: sessionId.value });
}

function confirmLotteryDraw() {
  const round = activeLotteryRound.value;
  if (!round) return showToast("请先在管理端创建抽奖轮次", "warn");
  openConfirm(
    `确认开抽「${round.title}」？`,
    `按票数加权随机抽取（可验算），大屏演完后公布。即将开始${round.spin_style === "wheel" ? "大转盘" : round.spin_style === "marble_race" ? "弹珠赛跑" : "摇奖机"}（剩余名额 ${round.remaining_quota}）。`,
    "开始抽取",
    async () => {
      const resp = await emitAck(socket, "lottery:draw", {
        sessionId: sessionId.value,
        lotteryRoundId: round.id,
        triggeredBy: "host",
      });
      if (!resp?.ok) return showToast(resp?.error || "抽奖失败", "error");
      showToast("已开始，大屏演完后公布", "success");
    }
  );
}

function confirmFinalize() {
  openConfirm("确认最终锁定本阶段？", "锁定后将彻底拒绝所有迟到的弱网补传与改分操作，不可撤回。", "最终锁定", async () => {
    const resp = await emitAck(socket, "stage:finalize", { sessionId: sessionId.value, stageId: currentStage.value.id });
    if (resp?.ok) showToast("本阶段已最终锁定", "warn");
  });
}

async function seedDemo() {
  try {
    await apiFetch(`/api/sessions/${sessionId.value}/test-mode/seed`, { method: "POST" });
    showToast("演练虚拟数据已生成", "success");
  } catch (e) {
    showToast(e.message, "error");
  }
}

async function resetCurrentStage() {
  if (!currentStage.value) return;
  const resp = await emitAck(socket, "stage:reset", { sessionId: sessionId.value, stageId: currentStage.value.id });
  if (resp?.ok) showToast("本阶段已重置", "warn");
}

async function undoLastLotteryDraw() {
  const r = activeLotteryRound.value;
  if (!r || !r.draws?.length) return;
  if (!window.confirm(`确认撤回《${r.title}》的最近一次开奖吗？前面已确认的中奖记录会保留。`)) return;
  try {
    await apiFetch(`/api/sessions/${sessionId.value}/lottery-rounds/${r.id}/undo-last-draw`, { method: "POST" });
    showToast("已撤回上一抽，可重新开出本次名额", "warn");
  } catch (e) {
    showToast(e.message, "error");
  }
}

async function resetCurrentLottery() {
  const r = activeLotteryRound.value;
  if (!r) return;
  try {
    await apiFetch(`/api/sessions/${sessionId.value}/lottery-rounds/${r.id}/reset`, { method: "POST" });
    showToast("本轮抽奖已重置", "warn");
  } catch (e) {
    showToast(e.message, "error");
  }
}

async function doStaffLogin() {
  staffLoading.value = true;
  try {
    const res = await apiFetch("/api/staff/login", {
      method: "POST",
      body: JSON.stringify({ ...staffLoginForm, requiredRole: "host" }),
    });
    localStorage.setItem(HOST_TOKEN_KEY, res.token);
    staffUser.value = res.user;
    showToast(`欢迎，${res.user.display_name}`, "success");
    await connectHostSocket();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    staffLoading.value = false;
  }
}

function logoutStaff() {
  localStorage.removeItem(HOST_TOKEN_KEY);
  staffUser.value = null;
  staffLoginForm.password = "";
  socket?.disconnect();
  socket = null;
}

async function connectHostSocket() {
  sessionId.value = await resolveSessionId();
  if (!sessionId.value) return;

  if (socket) socket.disconnect();
  socket = createSocket();
  socket.on("connect", async () => {
    const resp = await emitAck(socket, "session:join", { sessionId: sessionId.value, role: "host" });
    if (resp?.ok) hydrate(resp);
  });

  socket.on("stage:media_status", ({ stageId, state }) => {
    if (stageId !== currentStage.value?.id || !state) return;
    clearTimeout(audioTimer);
    audioState.value = state;
  });
  socket.on("session:state", (d) => hydrate(d));
  socket.on("participant:joined", ({ participants: list }) => { if (list) participants.value = list; });
  socket.on("stage:change", ({ stage, stageProgress: prog }) => {
    currentStage.value = stage;
    stageProgress.value = prog;
    const idx = stages.value.findIndex((s) => s.id === stage?.id);
    if (idx !== -1) stages.value[idx] = { ...stages.value[idx], ...stage };
    syncCountdown();
  });
  socket.on("question:progress", (p) => {
    stageProgress.value = { ...(stageProgress.value || {}), completedCount: p.answeredCount, completedParticipantIds: p.completedParticipantIds };
  });
  socket.on("subjective:vote:progress", (p) => {
    stageProgress.value = { ...(stageProgress.value || {}), completedCount: p.voteCount, completedParticipantIds: p.completedParticipantIds };
  });
  socket.on("game:progress", (p) => {
    stageProgress.value = { ...(stageProgress.value || {}), completedCount: p.completedCount, completedParticipantIds: p.completedParticipantIds };
  });
  socket.on("game:claim:result", (res) => {
    stageProgress.value = { ...(stageProgress.value || {}), solvedCount: res.solvedCount, totalPairs: res.totalPairs, claims: res.claims, standings: res.standings };
  });
  socket.on("leaderboard:updated", ({ mode, leaderboard: lb }) => {
    if (session.value && mode) session.value.leaderboard_mode = mode;
    if (lb) leaderboard.value = lb;
  });
  socket.on("leaderboard:mode_changed", ({ mode, leaderboard: lb }) => {
    if (session.value) session.value.leaderboard_mode = mode;
    if (lb) leaderboard.value = lb;
  });
  socket.on("danmaku:display_mode_changed", ({ mode }) => {
    if (session.value) session.value.danmaku_display_mode = mode;
  });
  socket.on("lottery:updated", ({ round }) => {
    const idx = lotteryRounds.value.findIndex((r) => r.id === round?.id);
    if (idx !== -1) lotteryRounds.value[idx] = round;
  });
  socket.on("campfire:update", (view) => (campfire.value = view));
  socket.on("connect", () => socket.emit("campfire:state", { sessionId: sessionId.value }, (r) => r?.ok && (campfire.value = r)));
  socket.on("ambient:updated", (config) => (ambientMode.value = config.mode));
  socket.on("lottery:draw:result", ({ round, newWinners }) => {
    showToast(`中奖：${(newWinners || []).map((w) => (w.prize ? `${w.nickname}（${w.prize}）` : w.nickname)).join("、")}`, "success");
    const idx = lotteryRounds.value.findIndex((r) => r.id === round?.id);
    if (idx !== -1) lotteryRounds.value[idx] = round;
  });
}

onMounted(async () => {
  apiFetch("/api/registrations/branding").then((res) => {
    if (res?.event_logo) brandingLogo.value = res.event_logo;
  }).catch(() => {});
  const savedToken = localStorage.getItem(HOST_TOKEN_KEY) || localStorage.getItem("partylive:staff:admin:token");
  if (savedToken) {
    try {
      const res = await apiFetch(`/api/staff/me?token=${encodeURIComponent(savedToken)}&requiredRole=host`);
      if (res?.ok && res.user) {
        staffUser.value = res.user;
        await connectHostSocket();
      }
    } catch {
      localStorage.removeItem(HOST_TOKEN_KEY);
    }
  }
});

onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
  socket?.disconnect();
});
</script>
