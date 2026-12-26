<template>
  <div class="min-h-screen h-[100dvh] bg-[#0B0F17] text-slate-100 flex flex-col max-w-lg mx-auto border-x border-slate-800/80 shadow-2xl">
    <!-- ==================== AUTH / LOGIN VIEW ==================== -->
    <div v-if="!me && !profileOnlySession" class="flex-1 overflow-y-auto px-5 py-8 flex flex-col justify-center space-y-6">
      <div class="text-center space-y-2.5">
        <picture class="block mx-auto w-44 h-44 sm:w-48 sm:h-48">
          <source
            v-if="String(session?.event_logo?.lg || session?.event_logo?.md || '').endsWith('.webp')"
            :srcset="withBase(session.event_logo.lg || session.event_logo.md)"
            type="image/webp"
          />
          <img
            :src="withBase(session?.event_logo?.fallbackPng || session?.event_logo?.lg || session?.event_logo?.md || '/shared/assets/icons/icon-512.png')"
            alt="活动标志"
            width="192"
            height="192"
            class="w-44 h-44 sm:w-48 sm:h-48 mx-auto object-contain drop-shadow-[0_10px_28px_rgba(0,0,0,0.55)]"
          />
        </picture>
        <h1 class="text-2xl font-black text-white tracking-tight">{{ session?.name || "乐聚互动 · LeParty" }}</h1>
        <p class="text-sm text-slate-400">乐聚多屏互动平台 · 答题 · 游戏 · 弹幕 · 抽奖</p>
      </div>

      <div v-if="!sessionId" class="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-center text-sm text-rose-300">
        未找到活动 Session，请扫描大屏二维码进入。
      </div>

      <template v-else>
        <!-- Forgot Password Flow -->
        <div v-if="showForgot" class="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div class="flex items-center justify-between">
            <span class="text-base font-black text-white">自助找回密码</span>
            <button @click="showForgot = false" class="min-h-[40px] px-3 text-sm font-semibold text-indigo-400">返回登录</button>
          </div>
          <div class="flex gap-2">
            <input v-model="forgotForm.username" placeholder="输入用户名或手机号" class="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 text-base text-white focus:outline-none focus:border-indigo-500" />
            <button @click="lookupQuestion" class="min-h-[48px] px-4 rounded-xl bg-slate-700 hover:bg-slate-600 text-sm font-bold text-white whitespace-nowrap active:scale-[0.98]">查安全问题</button>
          </div>
          <template v-if="forgotForm.question">
            <div class="p-3.5 rounded-xl bg-indigo-500/15 border border-indigo-400/40 text-sm text-indigo-100 space-y-1">
              <div class="text-xs text-indigo-300 font-semibold">你注册时选择的安全问题：</div>
              <div class="text-base font-bold text-white">{{ forgotForm.question }}</div>
            </div>
            <input v-model="forgotForm.answer" placeholder="输入安全问题答案" class="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 text-base text-white focus:outline-none focus:border-indigo-500" />
            <input v-model="forgotForm.newPassword" type="password" placeholder="设置新密码（至少 4 位）" class="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 text-base text-white focus:outline-none focus:border-indigo-500" />
            <input v-model="forgotForm.confirmNewPassword" type="password" placeholder="再次输入新密码确认" class="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 text-base text-white focus:outline-none focus:border-indigo-500" />
            <button @click="submitResetPassword" class="w-full min-h-[50px] py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-base active:scale-[0.98]">重置密码</button>
          </template>
        </div>

        <!-- Registered Account Login (v1 hides guest quick-join) -->
        <div v-else class="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div>
            <label class="text-sm text-slate-300 font-semibold block mb-1.5">用户名 / 手机号</label>
            <input v-model="loginForm.username" placeholder="注册时的手机号或用户名" class="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3.5 text-base text-white focus:outline-none focus:border-indigo-500" />
          </div>
          <div>
            <label class="text-sm text-slate-300 font-semibold block mb-1.5">密码</label>
            <input v-model="loginForm.password" type="password" placeholder="输入密码" @keyup.enter="doLogin" class="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3.5 text-base text-white focus:outline-none focus:border-indigo-500" />
          </div>
          <button @click="doLogin" :disabled="authLoading" class="w-full min-h-[52px] py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-black text-base active:scale-[0.98] transition">
            {{ authLoading ? "登录中..." : "登录加入活动" }}
          </button>
          <div class="flex items-center justify-between text-sm pt-1">
            <a :href="withBase(`/registration/?session=${sessionId}`)" class="py-1.5 text-amber-400 hover:underline font-bold">还没账号？现场注册 →</a>
            <button @click="showForgot = true" class="py-1.5 text-slate-300 hover:text-white font-semibold">忘记密码？</button>
          </div>
        </div>
      </template>
      <AttributionFooter />
    </div>

    <!-- ==================== STATUS-GATED PERSONAL PROFILE VIEW (Any Status Can Edit) ==================== -->
    <template v-else-if="profileOnlySession">
      <header class="shrink-0 px-4 py-3.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <img :src="withBase(session?.event_logo?.sm || '/shared/assets/icons/icon-192.png')" alt="活动标志" class="w-7 h-7 object-contain shrink-0" />
          <div class="text-sm font-black text-white truncate">个人中心 · 修改已报名资料</div>
        </div>
        <button
          @click="exitProfileOnly"
          class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold shrink-0"
        >
          退出登录
        </button>
      </header>
      <main class="flex-1 overflow-y-auto p-4 space-y-4">
        <div class="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 space-y-2">
          <div class="font-bold text-amber-300">当前暂未进入现场互动：{{ profileOnlySession.reason }}</div>
          <div class="text-[11px] text-slate-300 leading-relaxed">
            你仍可在下方查看并修改自己的已报名资料与照片；信息确认或审核通过后，点下方按钮即可重新进入互动。
          </div>
          <button
            type="button"
            @click="retryJoinFromProfileOnly"
            :disabled="authLoading"
            class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
          >
            {{ authLoading ? "检测中..." : "重新尝试进入活动" }}
          </button>
        </div>

        <ProfileEditor
          v-if="profileState.token && profileState.registrant"
          :profile-token="profileState.token"
          :registrant="profileState.registrant"
          @saved="onProfileSaved"
          @expired="exitProfileOnly"
        />
      </main>
    </template>

    <!-- ==================== LOGGED-IN INTERACTIVE VIEW ==================== -->
    <template v-else>
      <!-- TOP FIXED IDENTITY & LIVE SCORE BAR -->
      <header class="shrink-0 px-4 pt-3.5 pb-3 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-3">
        <div class="flex items-center gap-2.5 min-w-0">
          <AvatarBadge :photo="me.photo_now_path" :avatar="me.avatar" :name="me.nickname" size="sm" />
          <div class="min-w-0">
            <div class="text-sm font-extrabold text-white truncate flex items-center gap-1.5">
              <span v-if="me.seq_no" class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[11px]">#{{ me.seq_no }}</span>
              <span class="truncate">{{ me.nickname }}</span>
            </div>
            <div class="text-[11px] text-slate-400 truncate">
              <span v-if="me.employee_no" class="font-mono text-sky-300 mr-1.5">{{ me.employee_no }}</span>
              <span>{{ me.group_name || session?.name || "现场观众" }}</span>
            </div>
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            @click="openMyLedger"
            class="text-right px-2.5 py-1 rounded-xl bg-slate-800/70 hover:bg-slate-800 border border-slate-700/80 active:scale-[0.97] transition"
            title="点击查看积分明细"
          >
            <div class="text-[10px] text-slate-400">可用积分 · 明细 ▸</div>
            <div class="text-lg font-black text-amber-400 leading-tight">{{ me.total_score }} 分</div>
          </button>
          <button
            type="button"
            @click="showProfileDrawer = true"
            class="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sm font-bold text-indigo-300 whitespace-nowrap active:scale-[0.97]"
          >
            个人
          </button>
        </div>
      </header>

      <!-- Inactive / Banned Participant Blocker Banner -->
      <div v-if="me.status && me.status !== 'active'" class="flex-1 flex items-center justify-center p-6 text-center">
        <div class="bg-rose-500/10 border border-rose-500/40 rounded-2xl p-6 space-y-2.5 max-w-sm">
          <div class="text-4xl">🚫</div>
          <div class="text-base font-black text-rose-300">
            {{ me.status === "banned" ? "您的参会账号已被封禁" : "您的参会状态当前为暂未生效/已停用" }}
          </div>
          <p class="text-xs text-slate-300 leading-relaxed">
            非有效状态无法参与答题、游戏、抽奖或弹幕互动，请联系现场管理员为您恢复有效状态。
          </p>
        </div>
      </div>

      <template v-else>

      <!-- Optional Quick Tab if Lottery Rounds are Open -->
      <div v-if="openLotteryRounds.length" class="shrink-0 px-3 py-2 bg-slate-900/70 border-b border-slate-800 grid grid-cols-2 gap-1.5">
        <button
          @click="manualTab = 'stage'"
          class="py-1.5 rounded-lg text-xs font-bold transition"
          :class="effectiveTab === 'stage' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'"
        >当前环节</button>
        <button
          @click="manualTab = 'lottery'"
          class="py-1.5 rounded-lg text-xs font-bold transition"
          :class="effectiveTab === 'lottery' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-amber-300'"
        >🎁 抽奖押分 ({{ openLotteryRounds.length }})</button>
      </div>

      <!-- MIDDLE SCROLLABLE INTERACTION AREA -->
      <main class="flex-1 overflow-y-auto p-4 space-y-4">
        <!-- A. LOTTERY STAKING VIEW -->
        <template v-if="effectiveTab === 'lottery' && activeStakeRound">
          <div class="flex gap-1.5 overflow-x-auto pb-1" v-if="openLotteryRounds.length > 1">
            <button
              v-for="r in openLotteryRounds"
              :key="r.id"
              @click="selectedStakeRoundId = r.id"
              class="shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border"
              :class="activeStakeRound.id === r.id ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-slate-800 border-slate-700 text-slate-300'"
            >{{ r.title }}</button>
          </div>

          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4">
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-black text-amber-300">🎁 {{ activeStakeRound.title }}</span>
              <span class="text-[11px] text-slate-400 shrink-0">
                <template v-if="isFreeStakeRound">免费参与（0 分）</template>
                <template v-else>每份 {{ activeStakeRound.stake_unit_points }} 分{{ activeStakeRound.max_tickets_per_person > 0 ? ` · 限 ${activeStakeRound.max_tickets_per_person} 份` : "" }}</template>
              </span>
            </div>

            <!-- Gentle Cross-Round Winner Notice (Non-blocking) -->
            <div v-if="myOtherWonRounds.length" class="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-400/35 text-xs text-amber-200 leading-relaxed">
              💡 提醒：您已在本场获得过「{{ myOtherWonRounds.map((x) => x.title).join("、") }}」，请确认符合本场活动规则后再决定是否押注。
            </div>

            <!-- Current Round Entry + Withdraw Button (before draw starts) -->
            <div v-if="myCurrentRoundEntry" class="px-3 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 font-bold flex items-center justify-between gap-2 flex-wrap">
              <span>
                本轮已参与：{{ myCurrentRoundEntry.tickets }} 份
                <template v-if="myCurrentRoundEntry.staked_points > 0">（已扣 {{ myCurrentRoundEntry.staked_points }} 分）</template>
                <template v-else>（免费资格）</template>
              </span>
              <button
                v-if="activeStakeRound.can_withdraw"
                type="button"
                @click="withdrawStake"
                :disabled="stakeSubmitting"
                class="px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-rose-600/30 border border-rose-400/40 text-rose-200 text-[11px] font-black"
              >
                ↩️ 撤回{{ myCurrentRoundEntry.staked_points > 0 ? `（退 ${myCurrentRoundEntry.staked_points} 分）` : "参与" }}
              </button>
            </div>

            <!-- Case 1: Free Round (0 points) -->
            <template v-if="isFreeStakeRound">
              <div v-if="myCurrentRoundEntry" class="p-4 rounded-xl bg-slate-800/70 text-center text-xs text-emerald-300 font-bold">
                ✅ 您已领取本轮免费抽奖资格（每人限 1 份），静候大屏开奖！
              </div>
              <button
                v-else
                @click="submitStake"
                :disabled="stakeSubmitting"
                class="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-sm shadow-lg active:scale-95 transition"
              >
                {{ stakeSubmitting ? "领取中..." : "🎁 0 分免费报名参与本轮抽奖" }}
              </button>
            </template>

            <!-- Case 2: Reached Max Tickets Cap -->
            <div v-else-if="remainingAllowedTickets === 0" class="p-4 rounded-xl bg-slate-800/80 text-center space-y-1">
              <div class="text-sm font-bold text-amber-300">已达到本轮每人押注上限（{{ activeStakeRound.max_tickets_per_person }} 份）</div>
              <div class="text-xs text-slate-400">静候开奖，开抽前可点击上方「撤回」退回积分</div>
            </div>

            <!-- Case 3: Insufficient Score -->
            <div v-else-if="me.total_score < activeStakeRound.min_stake_points" class="p-4 rounded-xl bg-slate-800/80 text-center space-y-1">
              <div class="text-sm font-bold text-rose-400">当前积分不足（需至少 {{ activeStakeRound.min_stake_points }} 分）</div>
              <div class="text-xs text-slate-400">参与答题或互动游戏赢取积分即可押注抽奖！</div>
            </div>

            <!-- Case 4: Normal Paid Stake -->
            <template v-else>
              <div class="text-center py-1">
                <div class="text-xs text-slate-400">
                  本次拟押注积分
                  <span v-if="activeStakeRound.max_tickets_per_person > 0" class="text-amber-300">（还可再押 {{ remainingAllowedTickets }} 份）</span>
                </div>
                <div class="text-4xl font-black text-white mt-1">{{ safeBet }} <span class="text-base text-amber-400">分</span></div>
                <div class="text-xs text-emerald-400 font-bold mt-1">
                  可换取 {{ betTickets }} 份抽奖票{{ activeStakeRound.spin_style === "ball_machine" ? `（摇奖机内 ${betTickets} 颗球）` : "" }}
                </div>
              </div>

              <input
                v-model.number="betAmount"
                type="range"
                :min="activeStakeRound.min_stake_points"
                :max="maxBet"
                :step="activeStakeRound.stake_unit_points"
                class="w-full accent-amber-400 cursor-pointer"
              />

              <div class="grid grid-cols-3 gap-2">
                <button @click="stepBet(-1)" class="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-black text-sm">-{{ activeStakeRound.stake_unit_points }}</button>
                <button @click="stepBet(1)" class="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-black text-sm">+{{ activeStakeRound.stake_unit_points }}</button>
                <button @click="betAmount = maxBet" class="py-2.5 rounded-xl bg-rose-600/30 border border-rose-500/40 text-rose-200 font-bold text-xs">
                  {{ activeStakeRound.max_tickets_per_person > 0 ? "押满上限" : "梭哈全押" }}
                </button>
              </div>

              <div class="flex items-center justify-between text-xs pt-2 border-t border-slate-800">
                <span class="text-slate-400">扣分后剩余积分：</span>
                <span class="font-black" :class="betRemain === 0 ? 'text-rose-400' : 'text-white'">
                  {{ betRemain }} 分 {{ betRemain === 0 ? "(下轮将无资格)" : "" }}
                </span>
              </div>

              <button
                @click="submitStake"
                :disabled="safeBet < activeStakeRound.min_stake_points || stakeSubmitting"
                class="w-full py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-black text-sm shadow-lg active:scale-95 transition"
              >
                {{ stakeSubmitting ? "提交中..." : "确认押注（开抽前可撤回）" }}
              </button>
            </template>
          </div>
        </template>

        <!-- B. CURRENT STAGE INTERACTION -->
        <template v-else>
          <!-- Waiting / Standby / Content -->
          <div v-if="!currentStage || ['idle', 'ready'].includes(currentStage.status) || currentStage.type === 'content'" class="py-10 text-center space-y-3">
            <div class="text-5xl">🎉</div>
            <div class="text-base font-extrabold text-white">
              {{ currentStage?.status === "ready" ? `即将开始：${currentStage.title}` : "请关注大屏画面" }}
            </div>
            <div class="text-xs text-slate-400">主持人点击「开始」后，互动界面会自动出现在这里</div>
          </div>

          <!-- QUESTION: CHOICE OR MAJORITY CHOICE -->
          <div v-else-if="currentStage.type === 'question' && (currentStage.question_type === 'choice' || currentStage.question_type === 'majority_choice')" class="space-y-3.5">
            <div
              v-if="currentStage.question_type === 'majority_choice'"
              class="px-3.5 py-2.5 rounded-2xl bg-fuchsia-500/15 border border-fuchsia-400/40 text-xs sm:text-sm font-bold text-fuchsia-200 leading-relaxed"
            >
              👑 多数派获胜题：无标准答案，结算时选人数最多（并列第一均算赢）的选项全员 +{{ currentStage.points || 10 }} 分！
            </div>
            <img v-if="currentStage.photo_url" :src="withBase(currentStage.photo_url)" class="w-40 h-40 mx-auto rounded-2xl object-cover border-2 border-amber-400/60 shadow-lg" />
            <div class="text-base font-extrabold text-white leading-snug">{{ currentStage.question_text || currentStage.title }}</div>
            <div class="grid grid-cols-1 gap-2.5">
              <button
                v-for="opt in currentStage.options"
                :key="opt.id"
                @click="submitChoice(opt.id)"
                :disabled="currentStage.status !== 'open' || answerState.submitted"
                class="w-full min-h-[56px] py-3.5 px-4 rounded-2xl text-left flex items-center gap-3 font-extrabold text-base border-2 transition active:scale-[0.98]"
                :class="choiceBtnClass(opt.id)"
              >
                <span class="w-9 h-9 rounded-xl bg-black/30 flex items-center justify-center shrink-0">{{ opt.id }}</span>
                <span class="flex-1">{{ opt.label }}</span>
                <span
                  v-if="currentStage.question_type === 'majority_choice' && currentStage.status === 'settled' && majorityOptionCounts"
                  class="text-xs font-black px-2.5 py-1 rounded-full shrink-0"
                  :class="majorityWinners.includes(opt.id) ? 'bg-emerald-400/25 text-emerald-200' : 'bg-black/30 text-slate-400'"
                >
                  {{ majorityWinners.includes(opt.id) ? "👑 " : "" }}{{ majorityOptionCounts[opt.id] ?? 0 }} 票
                </span>
              </button>
            </div>
            <div v-if="answerState.failed" class="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-between gap-2">
              <span class="text-xs text-amber-200">提交未确认，可重试</span>
              <button @click="retryPendingAnswer" class="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-black">重试同步</button>
            </div>
            <div v-else-if="answerState.submitted && currentStage.status !== 'settled'" class="text-center text-xs font-bold text-emerald-400">
              {{ currentStage.question_type === "majority_choice" ? `✅ 已站队选项 ${answerState.value}，静候大屏揭晓多数派...` : `✅ 已提交选项 ${answerState.value}，等待大屏揭晓...` }}
            </div>
            <div
              v-else-if="currentStage.status === 'settled' && currentStage.question_type === 'majority_choice'"
              class="p-3.5 rounded-2xl text-center font-black text-sm"
              :class="didWinCurrentQuestion ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-slate-800 text-slate-300'"
            >
              <template v-if="!majorityWinners.length">本轮无人作答</template>
              <template v-else-if="didWinCurrentQuestion">
                🎉 站队多数派成功{{ majorityWinners.length > 1 ? "（并列第一）" : "" }}！+{{ currentStage.points }} 分
              </template>
              <template v-else>
                👑 本轮多数派胜出：{{ majorityWinnerDisplay }}
              </template>
            </div>
            <div v-else-if="currentStage.status === 'settled'" class="p-3.5 rounded-2xl text-center font-black text-sm" :class="didWinCurrentQuestion ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-slate-800 text-slate-300'">
              {{ didWinCurrentQuestion ? `🎉 回答正确！+${currentStage.points} 分` : `正确答案：${currentStage.correct_answer}` }}
            </div>
          </div>

          <!-- QUESTION: MUTUAL PICK (心有灵犀 · 每人选 1 人，单向保密) -->
          <div v-else-if="currentStage.type === 'question' && currentStage.question_type === 'mutual_pick'" class="space-y-3.5">
            <div class="px-3.5 py-2.5 rounded-2xl bg-pink-500/15 border border-pink-400/40 text-xs sm:text-sm font-bold text-pink-200 leading-relaxed">
              💞 心有灵犀：选出 1 位现场伙伴，若对方也选了你，双方各得 +{{ currentStage.points || 20 }} 分！（单向选择绝对保密）
            </div>
            <img v-if="currentStage.photo_url" :src="withBase(currentStage.photo_url)" class="w-40 h-40 mx-auto rounded-2xl object-cover border-2 border-pink-400/60 shadow-lg" />
            <div class="text-base font-extrabold text-white leading-snug">{{ currentStage.question_text || currentStage.title }}</div>

            <!-- Settled State -->
            <template v-if="currentStage.status === 'settled'">
              <div
                v-if="myMutualPartner"
                class="p-5 rounded-2xl bg-emerald-500/20 border-2 border-emerald-400/60 text-center space-y-3"
              >
                <div class="text-4xl">💘</div>
                <div class="text-base font-black text-emerald-300">
                  心有灵犀！你与「{{ myMutualPartner.nickname }}」双向奔赴成功！
                </div>
                <div class="flex justify-center">
                  <AvatarBadge :photo="myMutualPartner.photo_now_path" :avatar="myMutualPartner.avatar" :name="myMutualPartner.nickname" size="lg" />
                </div>
                <div class="text-sm font-black text-amber-300">获得积分奖励 +{{ currentStage.points || 20 }} 分</div>
              </div>
              <div v-else class="p-4 rounded-2xl bg-slate-800/90 border border-slate-700 text-center space-y-1.5">
                <div class="text-3xl">✨</div>
                <div class="text-sm font-black text-slate-200">差一点点就心有灵犀啦～</div>
                <div class="text-xs text-slate-400">
                  本轮共成功配对 {{ mutualMatchedPairs.length }} 对，所有单向选择均已严格保密
                </div>
              </div>

              <!-- Public Matched Pairs List -->
              <div v-if="mutualMatchedPairs.length" class="space-y-2 pt-1">
                <div class="text-xs font-bold text-pink-300">💞 本轮双向奔赴名单</div>
                <div
                  v-for="pair in mutualMatchedPairs"
                  :key="pair.pairKey"
                  class="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-pink-500/30 flex items-center justify-between gap-2 text-sm font-bold"
                >
                  <span class="truncate text-white">{{ pair.a.nickname }}</span>
                  <span class="text-pink-400 shrink-0">💘</span>
                  <span class="truncate text-white text-right">{{ pair.b.nickname }}</span>
                </div>
              </div>
            </template>

            <!-- Submitted Waiting State -->
            <template v-else-if="answerState.submitted">
              <div class="p-5 rounded-2xl bg-pink-500/10 border border-pink-400/35 text-center space-y-2">
                <div class="text-4xl">💘</div>
                <div class="text-base font-black text-pink-200">
                  已秘密锁定「{{ pickedMutualTargetName }}」
                </div>
                <div class="text-xs text-slate-400">静候主持人结算并由大屏揭晓双向奔赴结果…</div>
              </div>
            </template>

            <!-- Picking State -->
            <template v-else>
              <input
                v-model="mutualSearch"
                inputmode="search"
                placeholder="输入姓名、序号（如 3）或工号快速查找..."
                class="w-full bg-slate-900 border border-slate-700 focus:border-pink-400 rounded-xl px-4 py-3 text-base text-white focus:outline-none"
              />
              <div v-if="!mutualCandidates.length" class="p-6 text-center text-xs text-slate-400 bg-slate-900 rounded-2xl border border-slate-800">
                暂无可选的现场伙伴
              </div>
              <div v-else class="grid grid-cols-2 gap-2.5 max-h-[42dvh] overflow-y-auto pr-0.5">
                <button
                  v-for="p in mutualCandidates"
                  :key="p.id"
                  type="button"
                  @click="selectedMutualId = p.id"
                  :disabled="currentStage.status !== 'open'"
                  class="p-3 rounded-2xl border-2 text-left flex items-center gap-2.5 transition active:scale-[0.98]"
                  :class="selectedMutualId === p.id
                    ? 'bg-pink-600/30 border-pink-400 text-white shadow-lg'
                    : 'bg-slate-800/90 border-slate-700 text-slate-200 hover:border-pink-400/50'"
                >
                  <AvatarBadge :photo="p.photo_now_path" :avatar="p.avatar" :name="p.nickname" size="sm" />
                  <div class="min-w-0 flex-1">
                    <div class="text-sm font-extrabold truncate">{{ p.nickname }}</div>
                    <div class="text-[11px] text-slate-400 font-mono truncate">
                      <span v-if="p.seq_no">#{{ p.seq_no }}</span>
                      <span v-if="p.employee_no" class="ml-1">{{ p.employee_no }}</span>
                    </div>
                  </div>
                </button>
              </div>

              <button
                type="button"
                @click="submitMutualPick"
                :disabled="currentStage.status !== 'open' || !selectedMutualId"
                class="w-full min-h-[52px] py-3.5 rounded-2xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-400 hover:to-pink-500 disabled:opacity-40 text-white font-black text-base shadow-lg active:scale-[0.98] transition"
              >
                {{ selectedMutualTarget ? `💘 确认选择：${selectedMutualTarget.nickname}` : "请先点选 1 位伙伴" }}
              </button>
              <div v-if="answerState.failed" class="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-between gap-2">
                <span class="text-xs text-amber-200">提交未确认，可重试</span>
                <button @click="retryPendingAnswer" class="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-black">重试同步</button>
              </div>
            </template>
          </div>

          <!-- QUESTION: FILL IN BLANK -->
          <div v-else-if="currentStage.type === 'question' && currentStage.question_type === 'fill_in_blank'" class="space-y-4">
            <img v-if="currentStage.photo_url" :src="withBase(currentStage.photo_url)" class="w-40 h-40 mx-auto rounded-2xl object-cover border-2 border-amber-400/60" />
            <div class="text-base font-extrabold text-white leading-snug">{{ currentStage.question_text || currentStage.title }}</div>
            <input
              v-model="fillInput"
              :disabled="currentStage.status !== 'open' || answerState.submitted"
              placeholder="输入你的答案..."
              class="w-full bg-slate-900 border-2 border-slate-700 focus:border-indigo-500 rounded-2xl px-4 py-3.5 text-base font-bold text-white focus:outline-none"
            />
            <button
              @click="submitFill"
              :disabled="currentStage.status !== 'open' || answerState.submitted || !fillInput.trim()"
              class="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-black text-base"
            >
              {{ answerState.submitted ? "已提交" : "提交答案" }}
            </button>
            <button v-if="answerState.failed" @click="retryPendingAnswer" class="w-full py-3 rounded-xl bg-amber-500 text-slate-950 font-black text-sm">
              同步失败 · 点击重试
            </button>
          </div>

          <!-- QUESTION: SUBJECTIVE AUDIENCE VOTE -->
          <div v-else-if="currentStage.type === 'question' && currentStage.question_type === 'subjective' && currentStage.scoring_mode === 'audience_vote'" class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4">
            <div class="text-sm font-extrabold text-white">{{ currentStage.title }}</div>
            <div class="text-center py-2">
              <div class="text-xs text-slate-400">为「{{ currentStage.target_display_name || "台上表演" }}」打分</div>
              <div class="text-5xl font-black text-amber-400 mt-1">{{ voteScore }} <span class="text-base">分</span></div>
            </div>
            <input
              v-model.number="voteScore"
              type="range"
              :min="currentStage.vote_min || 1"
              :max="currentStage.vote_max || 10"
              :disabled="voteSubmitted || currentStage.status !== 'open'"
              class="w-full accent-amber-400"
            />
            <div class="flex justify-between text-xs text-slate-500 font-bold">
              <span>{{ currentStage.vote_min || 1 }} 分</span>
              <span>{{ currentStage.vote_max || 10 }} 分</span>
            </div>
            <button
              @click="submitVote"
              :disabled="voteSubmitted || currentStage.status !== 'open'"
              class="w-full py-3.5 rounded-2xl bg-indigo-600 disabled:opacity-40 text-white font-black text-sm"
            >
              {{ voteSubmitted ? `已打分 (${voteScore} 分)` : "提交评分" }}
            </button>
          </div>

          <!-- QUESTION: SUBJECTIVE HOST AWARD -->
          <div v-else-if="currentStage.type === 'question' && currentStage.question_type === 'subjective'" class="py-8 text-center space-y-2">
            <div class="text-5xl">🎤</div>
            <div class="text-base font-extrabold text-white">{{ currentStage.title }}</div>
            <div class="text-xs text-slate-400">现场举手抢答！由主持人现场判断并手动加分</div>
          </div>

          <!-- GAME: CLASSIC MATCH (Old Photo <-> New Photo 3D Pairing) -->
          <ClassicMatchGame
            v-else-if="currentStage.type === 'game' && currentStage.game_subtype === 'match_classic'"
            :stage="currentStage"
            :pairs="stageProgress?.classicPairs || []"
            :sync-state="classicSyncState"
            :saved-result="classicSavedResult"
            @complete="onClassicComplete"
            @retry-sync="retryClassicSync"
          />

          <!-- GAME: PHOTO DUEL RACE -->
          <div v-else-if="currentStage.type === 'game' && currentStage.game_subtype === 'match_photo_duel'" class="space-y-3">
            <div class="flex items-center justify-between text-xs">
              <span class="font-bold text-white">先点左列老照片，再点右列对应人名抢答！</span>
              <span class="text-amber-400 font-bold">余 {{ remainingDuelPairs.length }} 对</span>
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              <!-- Left column -->
              <div class="space-y-2">
                <button
                  v-for="pair in duelPairs"
                  :key="'L-' + pair.pairId"
                  @click="selectedDuelLeft = pair.pairId"
                  :disabled="!!duelClaimMap[pair.pairId] || currentStage.status !== 'open'"
                  class="w-full p-2.5 rounded-xl border-2 text-center transition flex flex-col items-center"
                  :class="duelClaimMap[pair.pairId]
                    ? 'opacity-30 grayscale border-slate-800 bg-slate-900'
                    : selectedDuelLeft === pair.pairId
                    ? 'border-amber-400 bg-amber-500/20'
                    : 'border-slate-700 bg-slate-800/80'"
                >
                  <img v-if="pair.leftPhoto" :src="withBase(pair.leftPhoto)" class="w-16 h-16 rounded-lg object-cover mb-1" />
                  <span v-else class="text-3xl mb-1">{{ pair.leftEmoji }}</span>
                  <span class="text-xs font-bold text-slate-200 truncate w-full">{{ duelClaimMap[pair.pairId] ? "✓ 已抢" : pair.leftLabel }}</span>
                </button>
              </div>
              <!-- Right column (shuffled) -->
              <div class="space-y-2">
                <button
                  v-for="pair in duelRightList"
                  :key="'R-' + pair.pairId"
                  @click="submitDuelClaim(pair)"
                  :disabled="!selectedDuelLeft || !!duelClaimMap[pair.pairId] || currentStage.status !== 'open'"
                  class="w-full p-2.5 rounded-xl border-2 text-center transition flex flex-col items-center"
                  :class="duelClaimMap[pair.pairId]
                    ? 'opacity-30 grayscale border-slate-800 bg-slate-900'
                    : selectedDuelLeft
                    ? 'border-indigo-500/70 bg-slate-800 hover:bg-indigo-600/30 active:scale-95'
                    : 'border-slate-800 bg-slate-900/60 text-slate-500'"
                >
                  <img v-if="pair.rightPhoto" :src="withBase(pair.rightPhoto)" class="w-16 h-16 rounded-lg object-cover mb-1" />
                  <span v-else class="text-3xl mb-1">{{ pair.rightEmoji }}</span>
                  <span class="text-xs font-extrabold text-white truncate w-full">{{ pair.rightLabel }}</span>
                </button>
              </div>
            </div>
          </div>
        </template>
      </main>

      <!-- BOTTOM FIXED GESTURE-ENABLED DANMAKU BAR + DRAWER -->
      <footer
        class="shrink-0 bg-slate-900/95 border-t border-slate-800 px-3.5 pt-2 safe-bottom"
        @touchstart.passive="onDanmakuTouchStart"
        @touchend.passive="onDanmakuTouchEnd"
      >
        <!-- Swipe Handle Bar -->
        <div class="flex justify-center pb-2" @click="danmakuOpen = !danmakuOpen">
          <div class="w-10 h-1 rounded-full bg-slate-600/80"></div>
        </div>
        <div v-if="danmakuOpen" class="mb-3 p-3 rounded-2xl bg-slate-800/95 border border-slate-700 space-y-2.5">
          <div class="flex flex-wrap gap-2 max-h-28 overflow-y-auto">
            <button
              v-for="p in danmakuPresets"
              :key="p.id"
              @click="sendDanmaku(p.label, p.id)"
              class="min-h-[36px] px-3.5 py-1.5 rounded-full text-sm font-semibold transition active:scale-95"
              :class="p.visual_effect || p.sound_url
                ? 'bg-amber-500/20 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30'
                : 'bg-slate-700 hover:bg-indigo-600 text-white'"
            >
              {{ p.label }}
            </button>
          </div>
          <div class="flex gap-2">
            <input
              v-model="danmakuInput"
              maxlength="20"
              placeholder="发一条弹幕（限 20 字）..."
              @keyup.enter="sendDanmaku(danmakuInput, null)"
              class="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-base text-white focus:outline-none focus:border-indigo-500"
            />
            <button
              @click="sendDanmaku(danmakuInput, null)"
              class="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold whitespace-nowrap active:scale-95"
            >发送</button>
          </div>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs sm:text-sm text-slate-400">
            {{ danmakuCooldown > 0 ? `冷却中 (${danmakuCooldown}s)` : `上滑或点击发弹幕（${session?.danmaku_cooldown_sec ?? 10}s 节流）` }}
          </span>
          <button
            @click="danmakuOpen = !danmakuOpen"
            class="min-h-[40px] px-4 py-1.5 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sm font-bold text-white active:scale-95"
          >
            {{ danmakuOpen ? "收起" : "💬 发弹幕" }}
          </button>
        </div>
      </footer>
      </template>
    </template>

    <CampfireTap
      v-if="campfireStatus !== 'idle' && me && (!me.status || me.status === 'active')"
      :status="campfireStatus"
      @tap="tapCampfire"
      @close="campfireStatus = 'idle'"
    />

    <!-- Personal Center Drawer (View / Edit Submitted Registration Info) -->
    <Teleport to="body">
      <div
        v-if="showProfileDrawer && me"
        class="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-center"
      >
        <div class="w-full max-w-lg h-[100dvh] bg-[#0B0F17] border-x border-slate-800 flex flex-col">
          <header
            class="shrink-0 px-4 pt-2.5 pb-3.5 bg-slate-900 border-b border-slate-800 space-y-2"
            @touchstart.passive="onDrawerHeaderTouchStart"
            @touchend.passive="onDrawerHeaderTouchEnd"
          >
            <div class="flex justify-center">
              <div class="w-10 h-1 rounded-full bg-slate-600"></div>
            </div>
            <div class="flex items-center justify-between gap-2">
              <div class="text-base font-black text-white">个人中心 · 修改已报名资料</div>
              <button
                type="button"
                @click="showProfileDrawer = false"
                class="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-bold text-slate-200"
              >
                返回互动
              </button>
            </div>
          </header>
          <div class="flex-1 overflow-y-auto p-4 space-y-4">
            <ProfileEditor
              v-if="profileState.token && profileState.registrant"
              :profile-token="profileState.token"
              :registrant="profileState.registrant"
              @saved="onProfileSaved"
              @expired="showProfileDrawer = false"
            />
            <div v-else class="p-4 rounded-2xl bg-slate-900 border border-slate-800 text-xs text-slate-400 text-center">
              当前账号暂无关联的已报名资料。
            </div>
            <button
              type="button"
              @click="logoutAudience"
              class="w-full py-2.5 rounded-xl bg-slate-900 border border-rose-500/40 text-rose-300 hover:bg-rose-500/10 text-xs font-bold"
            >
              退出当前账号
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- My Score Ledger Drawer (Transparent score history) -->
    <Teleport to="body">
      <div
        v-if="showLedgerDrawer && me"
        class="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-center"
        @click.self="showLedgerDrawer = false"
      >
        <div class="w-full max-w-lg h-[100dvh] bg-[#0B0F17] border-x border-slate-800 flex flex-col">
          <header class="shrink-0 px-4 py-3.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
            <div>
              <div class="text-base font-black text-white">我的积分明细</div>
              <div class="text-xs text-amber-400 font-bold">当前可用积分：{{ me.total_score }} 分</div>
            </div>
            <button
              type="button"
              @click="showLedgerDrawer = false"
              class="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-bold text-slate-200"
            >
              返回互动
            </button>
          </header>
          <div class="flex-1 overflow-y-auto p-4 space-y-2.5">
            <div v-if="ledgerLoading" class="py-10 text-center text-sm text-slate-400">加载积分记录中...</div>
            <div v-else-if="!myLedgerEntries.length" class="py-10 text-center text-sm text-slate-500">
              暂无积分变动记录，参与答题或小游戏即可赢得积分！
            </div>
            <div
              v-for="item in myLedgerEntries"
              :key="item.id"
              class="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3"
            >
              <div class="min-w-0">
                <div class="text-sm font-bold text-white break-words">{{ item.reason }}</div>
                <div class="text-[11px] text-slate-400 mt-1">{{ item.created_at }} · 余额 {{ item.balance_after }} 分</div>
              </div>
              <span
                class="text-base font-black font-mono shrink-0"
                :class="item.delta >= 0 ? 'text-emerald-400' : 'text-rose-400'"
              >
                {{ item.delta >= 0 ? `+${item.delta}` : item.delta }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <ToastContainer />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import CampfireTap from "./components/CampfireTap.vue";
import { apiFetch, createSocket, emitAck, resolveSessionId } from "@shared/socket.js";
import { withBase } from "@shared/basePath.js";
import { showToast } from "@shared/toast.js";
import AvatarBadge from "@shared/components/AvatarBadge.vue";
import ToastContainer from "@shared/components/ToastContainer.vue";
import AttributionFooter from "@shared/components/AttributionFooter.vue";
import ProfileEditor from "@shared/components/ProfileEditor.vue";
import ClassicMatchGame from "./components/ClassicMatchGame.vue";

const AVATARS = ["👩🏻‍💻", "🧑🏻‍🚀", "👩🏻‍🎨", "🧑🏻‍🍳", "👨🏻‍🎤", "👩🏻‍🔬", "🧑🏻‍🏫", "👨🏻‍💼", "🦊", "🐼", "🦁", "🐰"];

const sessionId = ref(null);
const session = ref(null);
const me = ref(null);
const currentStage = ref(null);
const stageProgress = ref(null);
const lastSettlement = ref(null);
const participants = ref([]);
const lotteryRounds = ref([]);
const danmakuPresets = ref([]);

const authMode = ref("login");
const authLoading = ref(false);
const showForgot = ref(false);
const showProfileDrawer = ref(false);
const showLedgerDrawer = ref(false);
const ledgerLoading = ref(false);
const myLedgerEntries = ref([]);
const profileOnlySession = ref(null); // { reason } when status-gated but authenticated for profile edits
const profileState = reactive({ token: "", registrant: null });
const loginForm = reactive({ username: "", password: "" });
const guestForm = reactive({ nickname: "", employeeNo: "", avatar: "👩🏻‍💻" });
const forgotForm = reactive({ username: "", question: "", answer: "", newPassword: "", confirmNewPassword: "" });

const manualTab = ref("stage");
const selectedStakeRoundId = ref(null);
const betAmount = ref(5);
const stakeSubmitting = ref(false);

const answerState = reactive({ stageId: null, value: "", submissionId: "", submitted: false, failed: false });
const fillInput = ref("");
const mutualSearch = ref("");
const selectedMutualId = ref("");
const voteScore = ref(8);
const voteSubmitted = ref(false);

const classicSyncState = ref("idle");
const classicSavedResult = ref(null);
const selectedDuelLeft = ref(null);

const danmakuOpen = ref(false);
const danmakuInput = ref("");
const danmakuCooldown = ref(0);

let socket = null;

// 篝火添柴
const campfireStatus = ref("idle");
function tapCampfire(n) {
  socket?.emit("campfire:tap", { sessionId: sessionId.value, n });
}
let heartbeatTimer = null;
let cooldownTimer = null;
let dmTouchStartY = 0;
let drawerTouchStartY = 0;

function onDanmakuTouchStart(e) {
  dmTouchStartY = e.touches?.[0]?.clientY || 0;
}
function onDanmakuTouchEnd(e) {
  const endY = e.changedTouches?.[0]?.clientY || 0;
  const dy = endY - dmTouchStartY;
  if (dy < -36 && !danmakuOpen.value) danmakuOpen.value = true;
  else if (dy > 36 && danmakuOpen.value) danmakuOpen.value = false;
}
function onDrawerHeaderTouchStart(e) {
  drawerTouchStartY = e.touches?.[0]?.clientY || 0;
}
function onDrawerHeaderTouchEnd(e) {
  const endY = e.changedTouches?.[0]?.clientY || 0;
  if (endY - drawerTouchStartY > 65) showProfileDrawer.value = false;
}

function tokenKey(sid) { return `partylive:${sid}:token`; }
function classicKey(sid, st) { return `partylive:${sid}:classic:${st.id}:${st.opened_at}`; }
function uuid() { return crypto.randomUUID ? crypto.randomUUID() : `sub-${Date.now()}-${Math.random()}`; }

const openLotteryRounds = computed(() => lotteryRounds.value.filter((r) => r.status !== "settled" && r.remaining_quota > 0));
const activeStakeRound = computed(() => {
  if (!openLotteryRounds.value.length) return null;
  return openLotteryRounds.value.find((r) => r.id === selectedStakeRoundId.value) || openLotteryRounds.value[0];
});
const effectiveTab = computed(() => {
  if (session.value?.screen_view_override === "lottery" || currentStage.value?.type === "lottery") {
    return openLotteryRounds.value.length ? "lottery" : "stage";
  }
  return manualTab.value;
});
const myCurrentRoundEntry = computed(() => {
  if (!activeStakeRound.value || !me.value) return null;
  return (activeStakeRound.value.entries || []).find((e) => e.participant_id === me.value.id) || null;
});
const isFreeStakeRound = computed(() => {
  const r = activeStakeRound.value;
  return !!r && (r.is_free || Number(r.stake_unit_points ?? 0) === 0);
});
const myOtherWonRounds = computed(() => {
  if (!activeStakeRound.value || !me.value) return [];
  return lotteryRounds.value.filter(
    (r) => r.id !== activeStakeRound.value.id && (r.winners || []).some((w) => w.id === me.value.id)
  );
});
const remainingAllowedTickets = computed(() => {
  const r = activeStakeRound.value;
  if (!r) return 0;
  const maxT = Number(r.max_tickets_per_person || 0);
  if (maxT <= 0) return Infinity;
  const held = Number(myCurrentRoundEntry.value?.tickets || 0);
  return Math.max(0, maxT - held);
});
const maxBet = computed(() => {
  const r = activeStakeRound.value;
  if (!r || !me.value || isFreeStakeRound.value) return 0;
  const unit = Math.max(1, Number(r.stake_unit_points || 1));
  const byScore = Math.floor(me.value.total_score / unit) * unit;
  if (Number.isFinite(remainingAllowedTickets.value)) {
    return Math.min(byScore, remainingAllowedTickets.value * unit);
  }
  return byScore;
});
const safeBet = computed(() => {
  const r = activeStakeRound.value;
  if (!r || isFreeStakeRound.value || maxBet.value < r.min_stake_points) return 0;
  const unit = Math.max(1, Number(r.stake_unit_points || 1));
  return Math.max(r.min_stake_points, Math.min(maxBet.value, Math.floor(betAmount.value / unit) * unit));
});
const betTickets = computed(() => {
  const r = activeStakeRound.value;
  if (!r || isFreeStakeRound.value) return 0;
  const unit = Math.max(1, Number(r.stake_unit_points || 1));
  return safeBet.value > 0 ? Math.floor(safeBet.value / unit) : 0;
});
const betRemain = computed(() => Math.max(0, (me.value?.total_score || 0) - safeBet.value));

const duelPairs = computed(() => (stageProgress.value?.pairs || []).slice(0, 8));
const duelRightList = computed(() => [...duelPairs.value].sort((a, b) => (a.rightLabel || "").localeCompare(b.rightLabel || "")));
const duelClaimMap = computed(() => {
  const m = {};
  for (const c of stageProgress.value?.claims || []) m[c.pair_id] = c;
  return m;
});
const remainingDuelPairs = computed(() => duelPairs.value.filter((p) => !duelClaimMap.value[p.pairId]));

const majorityWinners = computed(() => {
  const st = currentStage.value;
  if (!st || st.question_type !== "majority_choice" || st.status !== "settled") return [];
  const settleMatch = lastSettlement.value?.stageId === st.id ? lastSettlement.value : null;
  if (Array.isArray(settleMatch?.winningOptions)) return settleMatch.winningOptions;
  if (Array.isArray(stageProgress.value?.winningOptions)) return stageProgress.value.winningOptions;
  if (Array.isArray(st.winning_options)) return st.winning_options;
  try {
    const parsed = JSON.parse(st.correct_answer || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
});

const majorityOptionCounts = computed(() => {
  const st = currentStage.value;
  if (!st || st.question_type !== "majority_choice" || st.status !== "settled") return null;
  const settleMatch = lastSettlement.value?.stageId === st.id ? lastSettlement.value : null;
  return settleMatch?.optionCounts || stageProgress.value?.optionCounts || null;
});

const majorityWinnerDisplay = computed(() => {
  const opts = currentStage.value?.options || [];
  return majorityWinners.value
    .map((id) => {
      const o = opts.find((x) => x.id === id);
      return o ? `${o.id} · ${o.label}` : id;
    })
    .join(" / ");
});

const didWinCurrentQuestion = computed(() => {
  const st = currentStage.value;
  if (!st || st.status !== "settled" || !answerState.value) return false;
  if (st.question_type === "majority_choice") {
    return majorityWinners.value.includes(answerState.value);
  }
  return answerState.value === st.correct_answer;
});

const mutualCandidates = computed(() => {
  const myId = me.value?.id;
  const q = mutualSearch.value.trim().toLowerCase();
  return participants.value
    .filter((p) => p.id !== myId && p.status === "active")
    .filter((p) => {
      if (!q) return true;
      return (
        (p.nickname || "").toLowerCase().includes(q) ||
        String(p.seq_no || "").includes(q) ||
        (p.employee_no || "").toLowerCase().includes(q) ||
        (p.group_name || "").toLowerCase().includes(q)
      );
    });
});

const selectedMutualTarget = computed(() =>
  participants.value.find((p) => p.id === selectedMutualId.value) || null
);

const pickedMutualTargetName = computed(() => {
  const p = participants.value.find((x) => x.id === answerState.value);
  return p ? p.nickname : "已选伙伴";
});

const mutualMatchedPairs = computed(() => {
  const st = currentStage.value;
  if (!st || st.question_type !== "mutual_pick" || st.status !== "settled") return [];
  const settleMatch = lastSettlement.value?.stageId === st.id ? lastSettlement.value : null;
  if (Array.isArray(settleMatch?.matchedPairs)) return settleMatch.matchedPairs;
  if (Array.isArray(stageProgress.value?.matchedPairs)) return stageProgress.value.matchedPairs;
  if (Array.isArray(st.matched_pairs)) return st.matched_pairs;
  try {
    const parsed = JSON.parse(st.correct_answer || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
});

const myMutualPartner = computed(() => {
  const myId = me.value?.id;
  if (!myId) return null;
  for (const pair of mutualMatchedPairs.value) {
    if (pair?.a?.id === myId) return pair.b;
    if (pair?.b?.id === myId) return pair.a;
  }
  return null;
});

function stepBet(dir) {
  const r = activeStakeRound.value;
  if (!r) return;
  betAmount.value = Math.max(r.min_stake_points, Math.min(maxBet.value, safeBet.value + dir * r.stake_unit_points));
}

// 本机已交卷的配对成绩按「关卡 + 本局开始时间」恢复，重置或再来一局后自动清空
watch(
  () => `${currentStage.value?.id}|${currentStage.value?.opened_at}`,
  () => {
    let saved = null;
    if (currentStage.value?.opened_at) {
      try { saved = JSON.parse(localStorage.getItem(classicKey(sessionId.value, currentStage.value))); } catch { /* 忽略损坏的缓存 */ }
    }
    classicSavedResult.value = saved;
    classicSyncState.value = saved ? saved.syncState || "failed" : "idle";
  }
);

function resetStageLocalState(stage) {
  if (!stage) return;
  // 重置或新开一局后 opened_at 会变，据此清掉本机的上一局状态
  const stageRoundKey = `${stage.id}:${stage.round_no || 1}:${stage.opened_at || ""}`;
  if (answerState.stageId !== stageRoundKey) {
    answerState.stageId = stageRoundKey;
    answerState.value = "";
    answerState.submissionId = "";
    answerState.submitted = false;
    answerState.failed = false;
    fillInput.value = "";
    mutualSearch.value = "";
    selectedMutualId.value = "";
    voteSubmitted.value = false;
    voteScore.value = Math.round(((stage.vote_min || 1) + (stage.vote_max || 10)) / 2);
    selectedDuelLeft.value = null;
  }
}

function hydrate(data) {
  if (!data) return;
  if (data.session) session.value = data.session;
  if (data.me) me.value = data.me;
  if (data.currentStage !== undefined) {
    currentStage.value = data.currentStage;
    resetStageLocalState(data.currentStage);
  }
  if (data.stageProgress !== undefined) stageProgress.value = data.stageProgress;
  if (data.participants) participants.value = data.participants;
  if (data.lotteryRounds) {
    lotteryRounds.value = data.lotteryRounds;
    if (!selectedStakeRoundId.value && openLotteryRounds.value.length) {
      selectedStakeRoundId.value = openLotteryRounds.value[0].id;
    }
  }
  if (data.danmakuPresets) danmakuPresets.value = data.danmakuPresets;
  if (data.leaderboard?.individual && me.value) {
    const mine = data.leaderboard.individual.find((p) => p.id === me.value.id);
    if (mine) me.value.total_score = mine.total_score;
  }
}

async function connectSocket() {
  if (socket) socket.disconnect();
  socket = createSocket();
  socket.on("connect", async () => {
    const token = localStorage.getItem(tokenKey(sessionId.value));
    const resp = await emitAck(socket, "session:join", {
      sessionId: sessionId.value,
      role: "audience",
      token,
      participantId: me.value?.id,
    });
    const fire = await emitAck(socket, "campfire:state", { sessionId: sessionId.value });
    if (fire?.status === "gathering") campfireStatus.value = "gathering";
    if (resp?.ok) hydrate(resp);
  });

  socket.on("campfire:status", ({ status }) => {
    // 只有正在添柴的人才需要看“升空了”的提示
    campfireStatus.value = status === "launched" && campfireStatus.value !== "gathering" ? "idle" : status;
  });
  socket.on("session:state", (d) => hydrate(d));
  socket.on("participant:joined", ({ participants: list }) => {
    if (list) participants.value = list;
  });
  socket.on("participant:updated", (upd) => {
    if (me.value && upd?.participantId === me.value.id) {
      me.value = { ...me.value, status: upd.status, seq_no: upd.seq_no, employee_no: upd.employee_no, nickname: upd.nickname, total_score: upd.total_score };
      if (upd.status !== "active") showToast("管理员已将您的参会状态设为无效/停用", "error", 4500);
    }
  });
  socket.on("stage:change", ({ stage, stageProgress: prog, settlement }) => {
    currentStage.value = stage;
    stageProgress.value = prog;
    if (settlement) lastSettlement.value = settlement;
    else if (lastSettlement.value?.stageId !== stage?.id || stage?.status !== "settled") lastSettlement.value = null;
    resetStageLocalState(stage);
    if (stage?.type === "lottery") manualTab.value = "lottery";
    else manualTab.value = "stage";
  });
  socket.on("stage:settled", (payload) => {
    lastSettlement.value = payload;
    if (payload?.stage) currentStage.value = payload.stage;
    if (payload?.fullLeaderboard?.individual && me.value) {
      const mine = payload.fullLeaderboard.individual.find((p) => p.id === me.value.id);
      if (mine) me.value.total_score = mine.total_score;
    }
  });
  socket.on("game:claim:result", (res) => {
    stageProgress.value = { ...(stageProgress.value || {}), solvedCount: res.solvedCount, totalPairs: res.totalPairs, claims: res.claims, standings: res.standings };
  });
  socket.on("leaderboard:updated", ({ leaderboard }) => {
    if (leaderboard?.individual && me.value) {
      const mine = leaderboard.individual.find((p) => p.id === me.value.id);
      if (mine) me.value.total_score = mine.total_score;
    }
  });
  socket.on("lottery:round_changed", ({ round }) => {
    const idx = lotteryRounds.value.findIndex((r) => r.id === round?.id);
    if (idx !== -1) lotteryRounds.value[idx] = round;
    else if (round) lotteryRounds.value.push(round);
    selectedStakeRoundId.value = round?.id;
    manualTab.value = "lottery";
  });
  socket.on("lottery:updated", ({ round }) => {
    const idx = lotteryRounds.value.findIndex((r) => r.id === round?.id);
    if (idx !== -1) lotteryRounds.value[idx] = round;
  });
  socket.on("lottery:draw:result", ({ round, newWinners }) => {
    const idx = lotteryRounds.value.findIndex((r) => r.id === round?.id);
    if (idx !== -1) lotteryRounds.value[idx] = round;
    const mine = me.value && (newWinners || []).find((w) => w.id === me.value.id);
    if (mine) {
      showToast(`🎉 恭喜你中奖啦${mine.prize ? `：${mine.prize}` : ""}！请向主持人示意领奖！`, "success", 5000);
    }
  });

  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = setInterval(() => {
    if (socket?.connected && me.value) {
      socket.emit("participant:heartbeat", { sessionId: sessionId.value, participantId: me.value.id });
    }
  }, 15000);
}

// ==================== AUTH ACTIONS ====================
async function doLogin() {
  authLoading.value = true;
  try {
    const res = await apiFetch("/api/registrations/login", {
      method: "POST",
      body: JSON.stringify({ sessionId: sessionId.value, ...loginForm }),
    });
    localStorage.setItem(tokenKey(sessionId.value), res.token);
    me.value = res.participant;
    profileOnlySession.value = null;
    if (res.profileToken && res.registrant) {
      profileState.token = res.profileToken;
      profileState.registrant = res.registrant;
    }
    showToast(`欢迎回来，${me.value.nickname}！`, "success");
    await connectSocket();
  } catch (e) {
    // Even if approval is pending/rejected or participant is inactive, allow viewing & editing submitted profile
    if (e.data?.profileToken && e.data?.registrant) {
      profileState.token = e.data.profileToken;
      profileState.registrant = e.data.registrant;
      profileOnlySession.value = { reason: e.message || "当前状态暂无法参与现场互动" };
      showToast("已登录个人中心，可查看或修改已报名资料", "warn");
    } else {
      showToast(e.message, "error");
    }
  } finally {
    authLoading.value = false;
  }
}

function onProfileSaved({ profileToken, registrant }) {
  profileState.token = profileToken;
  profileState.registrant = registrant;
  if (me.value && registrant) {
    me.value.nickname = registrant.name;
    me.value.employee_no = registrant.employee_no || "";
    me.value.photo_now_path = registrant.photo_now_path || "";
    me.value.photo_old_path = registrant.photo_old_path || "";
  }
  if (registrant?.username) {
    loginForm.username = registrant.username;
  }
}

function exitProfileOnly() {
  profileOnlySession.value = null;
  profileState.token = "";
  profileState.registrant = null;
  loginForm.password = "";
}

async function retryJoinFromProfileOnly() {
  if (!loginForm.password) {
    exitProfileOnly();
    showToast("请重新输入密码登录", "info");
    return;
  }
  await doLogin();
}

function logoutAudience() {
  if (sessionId.value) localStorage.removeItem(tokenKey(sessionId.value));
  socket?.disconnect();
  socket = null;
  me.value = null;
  showProfileDrawer.value = false;
  profileOnlySession.value = null;
  profileState.token = "";
  profileState.registrant = null;
  loginForm.password = "";
  showToast("已退出登录", "info");
}

async function doGuestJoin() {
  if (!guestForm.nickname.trim()) return showToast("请输入昵称", "warn");
  authLoading.value = true;
  try {
    const res = await apiFetch(`/api/sessions/${sessionId.value}/join`, {
      method: "POST",
      body: JSON.stringify(guestForm),
    });
    localStorage.setItem(tokenKey(sessionId.value), res.token);
    me.value = res.participant;
    showToast(`已加入活动，${me.value.nickname}！`, "success");
    await connectSocket();
  } catch (e) {
    showToast(e.message, "error");
  } finally {
    authLoading.value = false;
  }
}

async function lookupQuestion() {
  try {
    const res = await apiFetch(`/api/registrations/security-question?username=${encodeURIComponent(forgotForm.username)}`);
    forgotForm.question = res.securityQuestion;
  } catch (e) {
    showToast(e.message, "error");
  }
}

async function submitResetPassword() {
  if (forgotForm.newPassword.length < 4) {
    return showToast("新密码至少 4 位", "warn");
  }
  if (forgotForm.newPassword !== forgotForm.confirmNewPassword) {
    return showToast("两次输入的新密码不一致", "warn");
  }
  try {
    const res = await apiFetch("/api/registrations/reset-password", {
      method: "POST",
      body: JSON.stringify({
        username: forgotForm.username,
        securityAnswer: forgotForm.answer,
        newPassword: forgotForm.newPassword,
      }),
    });
    showToast(res.message || "密码已重置", "success");
    loginForm.username = forgotForm.username;
    loginForm.password = forgotForm.newPassword;
    forgotForm.confirmNewPassword = "";
    showForgot.value = false;
  } catch (e) {
    showToast(e.message, "error");
  }
}

// ==================== QUIZ & VOTE ACTIONS ====================
function choiceBtnClass(optId) {
  const st = currentStage.value;
  if (st?.status === "settled") {
    const isWinner = st.question_type === "majority_choice"
      ? majorityWinners.value.includes(optId)
      : optId === st.correct_answer;
    if (isWinner) return "bg-emerald-600/35 border-emerald-400 text-white";
    if (optId === answerState.value) return "bg-rose-600/35 border-rose-400 text-rose-100";
    return "bg-slate-900 border-slate-800 text-slate-500";
  }
  if (answerState.value === optId) return "bg-indigo-600 border-indigo-300 text-white shadow-lg";
  return "bg-slate-800 border-slate-700 text-slate-100 hover:border-indigo-400";
}

async function sendAnswer(val, isManual = false) {
  if (!currentStage.value || !me.value) return;
  const subId = answerState.submissionId || uuid();
  answerState.value = val;
  answerState.submissionId = subId;
  answerState.failed = false;
  try {
    const resp = await emitAck(socket, "question:answer", {
      sessionId: sessionId.value,
      stageId: currentStage.value.id,
      participantId: me.value.id,
      answerValue: val,
      submissionId: subId,
      manualSync: isManual,
    });
    if (resp?.accepted) {
      answerState.submitted = true;
      showToast("提交成功！", "success");
    } else if (resp?.conflict) {
      answerState.submitted = true;
      showToast("检测到不同答案，以最早记录为准", "warn");
    } else {
      answerState.failed = true;
      showToast(resp?.message || resp?.error || "提交失败", "error");
    }
  } catch (e) {
    answerState.failed = true;
    showToast("网络波动，请点击重试同步", "warn");
  }
}

function submitChoice(optId) {
  if (answerState.submitted) return;
  sendAnswer(optId, false);
}

function submitFill() {
  if (!fillInput.value.trim() || answerState.submitted) return;
  sendAnswer(fillInput.value.trim(), false);
}

function submitMutualPick() {
  if (!selectedMutualId.value || answerState.submitted) return;
  sendAnswer(selectedMutualId.value, false);
}

function retryPendingAnswer() {
  if (answerState.value) sendAnswer(answerState.value, true);
}

async function submitVote() {
  if (voteSubmitted.value || !currentStage.value || !me.value) return;
  try {
    const resp = await emitAck(socket, "subjective:vote:submit", {
      sessionId: sessionId.value,
      stageId: currentStage.value.id,
      participantId: me.value.id,
      score: voteScore.value,
      submissionId: uuid(),
    });
    if (resp?.accepted) {
      voteSubmitted.value = true;
      showToast(`已打分 ${voteScore.value} 分`, "success");
    } else {
      showToast(resp?.error || "打分失败", "error");
    }
  } catch {
    showToast("网络波动，请重试", "warn");
  }
}

// ==================== GAMES ACTIONS ====================
async function syncClassicResult(payload, via = "auto") {
  classicSyncState.value = "syncing";
  try {
    const resp = await emitAck(socket, "game:result:submit", {
      sessionId: sessionId.value,
      stageId: currentStage.value.id,
      participantId: me.value.id,
      submissionId: payload.submissionId,
      elapsedMs: payload.elapsedMs,
      correctCount: payload.correctCount,
      syncedVia: via,
      clientSubmittedAt: payload.clientSubmittedAt,
    });
    if (resp?.ok) {
      classicSyncState.value = "synced";
      const updated = { ...payload, syncState: "synced" };
      classicSavedResult.value = updated;
      localStorage.setItem(classicKey(sessionId.value, currentStage.value), JSON.stringify(updated));
      showToast("成绩已同步到服务器！", "success");
    } else if (resp?.conflict) {
      classicSyncState.value = "conflict";
      showToast("检测到记录冲突，已保留原始成绩", "warn");
    } else {
      classicSyncState.value = "failed";
      showToast(resp?.error || "同步失败，请点击重试", "error");
    }
  } catch {
    classicSyncState.value = "failed";
    showToast("网络波动，成绩已暂存手机本地", "warn");
  }
}

function onClassicComplete({ elapsedMs, correctCount }) {
  const payload = {
    submissionId: uuid(),
    elapsedMs,
    correctCount,
    clientSubmittedAt: new Date().toISOString(),
    syncState: "syncing",
  };
  classicSavedResult.value = payload;
  localStorage.setItem(classicKey(sessionId.value, currentStage.value), JSON.stringify(payload));
  syncClassicResult(payload, "auto");
}

function retryClassicSync() {
  if (classicSavedResult.value) syncClassicResult(classicSavedResult.value, "manual");
}

async function submitDuelClaim(rightPair) {
  if (!selectedDuelLeft.value || !currentStage.value || !me.value) return;
  const leftId = selectedDuelLeft.value;
  selectedDuelLeft.value = null;
  try {
    const resp = await emitAck(socket, "game:claim", {
      sessionId: sessionId.value,
      stageId: currentStage.value.id,
      participantId: me.value.id,
      pairId: leftId,
      choice: rightPair.pairId,
    });
    if (resp?.ok) {
      showToast("🎉 抢答成功！+1 对！", "success");
    } else if (resp?.reason === "already_claimed") {
      showToast("手慢一步，这一对已被别人抢先啦", "warn");
    } else if (resp?.reason === "wrong_match") {
      showToast("配对不对哦，不扣分，继续抢！", "info");
    } else {
      showToast(resp?.reason || "抢答未成功", "warn");
    }
  } catch {
    showToast("网络波动，请重试", "warn");
  }
}

// ==================== SCORE LEDGER, LOTTERY & DANMAKU ====================
async function openMyLedger() {
  if (!sessionId.value || !me.value) return;
  showLedgerDrawer.value = true;
  ledgerLoading.value = true;
  try {
    const token = localStorage.getItem(tokenKey(sessionId.value)) || me.value.token || "";
    const res = await apiFetch(`/api/sessions/${sessionId.value}/me/ledger?token=${encodeURIComponent(token)}`);
    myLedgerEntries.value = res.entries || [];
    if (res.participant) me.value.total_score = res.participant.total_score;
  } catch (e) {
    showToast(e.message || "加载积分明细失败", "error");
  } finally {
    ledgerLoading.value = false;
  }
}

async function submitStake() {
  const r = activeStakeRound.value;
  if (!r || stakeSubmitting.value) return;
  if (!isFreeStakeRound.value && safeBet.value < r.min_stake_points) return;
  stakeSubmitting.value = true;
  try {
    const resp = await emitAck(socket, "lottery:stake", {
      sessionId: sessionId.value,
      lotteryRoundId: r.id,
      participantId: me.value.id,
      stakedPoints: isFreeStakeRound.value ? 0 : safeBet.value,
    });
    if (resp?.ok) {
      me.value.total_score = resp.newTotalScore;
      showToast(
        resp.deductedPoints > 0
          ? `已扣除 ${resp.deductedPoints} 分，换取 ${resp.addedTickets} 份抽奖票！`
          : `已免费领取 ${resp.addedTickets} 份抽奖资格！`,
        "success"
      );
      if (!isFreeStakeRound.value) {
        betAmount.value = Math.min(r.min_stake_points, maxBet.value);
      }
    } else {
      showToast(resp?.error || "押注失败", "error");
    }
  } catch (e) {
    showToast(e.message, "error");
  } finally {
    stakeSubmitting.value = false;
  }
}

async function withdrawStake() {
  const r = activeStakeRound.value;
  if (!r || stakeSubmitting.value) return;
  stakeSubmitting.value = true;
  try {
    const resp = await emitAck(socket, "lottery:withdraw", {
      sessionId: sessionId.value,
      lotteryRoundId: r.id,
      participantId: me.value.id,
    });
    if (resp?.ok) {
      me.value.total_score = resp.newTotalScore;
      showToast(
        resp.refundedPoints > 0
          ? `已撤回本轮押注，退回 ${resp.refundedPoints} 分！`
          : "已取消本轮免费抽奖报名",
        "info"
      );
    } else {
      showToast(resp?.error || "撤回失败", "error");
    }
  } catch (e) {
    showToast(e.message, "error");
  } finally {
    stakeSubmitting.value = false;
  }
}

async function sendDanmaku(text, presetId) {
  const clean = String(text || "").trim();
  if (!clean) return;
  if (danmakuCooldown.value > 0) return showToast(`请等待 ${danmakuCooldown.value} 秒再发`, "warn");
  try {
    const resp = await emitAck(socket, "danmaku:submit", {
      sessionId: sessionId.value,
      participantId: me.value.id,
      content: clean,
      presetId,
    });
    if (resp?.ok) {
      danmakuInput.value = "";
      showToast("弹幕已直发大屏！", "success");
      danmakuCooldown.value = resp.cooldownSec ?? 10;
      if (cooldownTimer) clearInterval(cooldownTimer);
      cooldownTimer = setInterval(() => {
        danmakuCooldown.value--;
        if (danmakuCooldown.value <= 0) clearInterval(cooldownTimer);
      }, 1000);
    } else {
      showToast(resp?.message || resp?.error || "发送失败", "warn");
      if (resp?.waitSec) danmakuCooldown.value = resp.waitSec;
    }
  } catch {
    showToast("发送失败，请重试", "error");
  }
}

watch(activeStakeRound, (r) => {
  if (r) betAmount.value = Math.min(maxBet.value, Math.max(r.min_stake_points, r.stake_unit_points * 2));
});

onMounted(async () => {
  sessionId.value = await resolveSessionId();
  if (!sessionId.value) return;

  try {
    const initial = await apiFetch(`/api/sessions/${sessionId.value}`);
    hydrate(initial);
  } catch {}

  const savedToken = localStorage.getItem(tokenKey(sessionId.value));
  if (savedToken) {
    try {
      const res = await apiFetch(`/api/sessions/${sessionId.value}/me?token=${encodeURIComponent(savedToken)}`);
      if (res?.ok && res.participant) {
        me.value = res.participant;
        if (res.profileToken && res.registrant) {
          profileState.token = res.profileToken;
          profileState.registrant = res.registrant;
        }
        await connectSocket();
      }
    } catch {
      localStorage.removeItem(tokenKey(sessionId.value));
    }
  }
});

onBeforeUnmount(() => {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (cooldownTimer) clearInterval(cooldownTimer);
  socket?.disconnect();
});
</script>
