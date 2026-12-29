<template>
  <div
    class="relative w-screen h-screen overflow-hidden select-none"
    :class="{ 'anim-shake': shaking }"
    :style="{
      background: theme.surface_color || '#22070D',
      '--screen-font-scale': Math.max(0.8, Math.min(1.6, Number(theme.font_scale) || 1.15)),
      '--screen-media-scale': Math.max(0.75, Math.min(1.5, Number(theme.media_scale) || 1.15)),
    }"
  >
    <!-- Unified Theme Background Layer -->
    <img
      v-if="theme.background_asset_url && activeView !== 'html5_game'"
      :src="withBase(theme.background_asset_url)"
      alt="大屏背景"
      class="absolute inset-0 w-full object-cover transition-opacity duration-700"
      :class="[backgroundFitClass(theme.background_asset_url), { 'anim-kenburns': hasEffect('parallax_zoom') }]"
    />
    <div
      v-if="activeView !== 'html5_game'"
      class="absolute inset-0"
      :style="{ background: themeVeil(theme.surface_color, activeView !== 'standby') }"
    ></div>
    <ParticleCanvas
      v-if="hasEffect('particles') && activeView !== 'html5_game'"
      :color="theme.particle_color || 'rgba(245,196,81,0.7)'"
      :count="40"
    />

    <!-- 右上角唯一的控制按钮，其余功能都收在里面 -->
    <ScreenMenu
      :muted="muted"
      :corner-qr="cornerQr"
      :ambient-mode="ambientMode"
      :campfire="activeView === 'standby' && ambientMode === 'bonfire' ? campfire : null"
      @mute="toggleMute"
      @fullscreen="toggleFullscreen"
      @qr="toggleCornerQr"
      @ambient="setAmbient"
      @campfire="campfireControl"
    />

    <!-- 右下角常驻加入二维码（扫码页本身已有大码，不重复显示） -->
    <div
      v-if="cornerQr && activeView !== 'qrcode' && qrInfo?.qrcodes?.playQr"
      class="fixed bottom-4 right-4 z-40 p-2 rounded-2xl bg-white shadow-2xl text-center"
    >
      <img :src="qrInfo.qrcodes.playQr" alt="加入二维码" class="block w-[18vh] min-w-28 max-w-48 aspect-square" />
      <div class="text-xs font-black text-slate-900 mt-1">扫码加入</div>
    </div>

    <!-- MAIN STAGE CONTENT -->
    <div class="relative z-10 w-full h-full flex flex-col justify-between p-8 md:p-12">
      <!-- 0. NO SESSION -->
      <div v-if="!sessionId" class="flex-1 flex flex-col items-center justify-center text-center gap-4">
        <div class="text-5xl font-black" style="color: var(--theme-accent);">乐聚互动 · LeParty</div>
        <div class="text-2xl opacity-80">请先在管理端创建活动，或在 URL 中传入 ?session=ID</div>
      </div>

      <!-- 1. STANDBY SCREEN -->
      <div v-else-if="activeView === 'standby' && ambientMode !== 'title'" class="flex-1">
        <AmbientStage
          :mode="ambientMode"
          :people="ambient.people"
          :config="ambient.config"
          :title="theme.idle_title_text || session?.name || '聚会现场'"
          :subtitle="theme.idle_subtitle_text || ''"
          :wordart="theme.idle_title_style || 'gold-emboss'"
          :logo="session?.event_logo"
          :campfire="campfire"
        />
      </div>

      <div v-else-if="activeView === 'standby'" class="flex-1 flex flex-col items-center justify-center text-center">
        <EventLogo
          large
          :logo="session?.event_logo"
          class="mb-6 drop-shadow-[0_12px_36px_rgba(0,0,0,0.55)] transition-all duration-300"
          style="width: min(44vh, calc(13.5rem * var(--screen-media-scale))); height: min(44vh, calc(13.5rem * var(--screen-media-scale)));"
        />
        <h1
          :class="[`wordart-${theme.idle_title_style || 'gold-emboss'}`, hasEffect('shimmer') ? 'anim-shimmer' : '']"
          class="leading-tight max-w-[90%] transition-[font-size] duration-300"
          style="font-size: calc(clamp(4.2rem, 7.2vw, 7.5rem) * var(--screen-font-scale));"
        >
          {{ theme.idle_title_text || session?.name || "聚会现场" }}
        </h1>
        <p
          v-if="theme.idle_subtitle_text"
          class="mt-6 font-medium tracking-widest opacity-90 transition-[font-size] duration-300"
          style="color: var(--theme-muted); font-size: calc(clamp(1.6rem, 2.6vw, 2.75rem) * var(--screen-font-scale));"
        >
          {{ theme.idle_subtitle_text }}
        </p>
      </div>

      <!-- 2. QR CODE JOIN SCREEN -->
      <div v-else-if="activeView === 'qrcode'" class="flex-1 flex flex-col items-center justify-center text-center gap-6">
        <div
          class="font-black transition-all duration-300"
          style="color: var(--theme-accent); font-size: calc(clamp(2.2rem, 3.6vw, 3.5rem) * var(--screen-font-scale));"
        >
          📱 微信 / 浏览器扫码加入现场互动
        </div>
        <div class="flex flex-col md:flex-row items-center gap-10">
          <div class="shrink-0 p-5 rounded-3xl bg-white shadow-2xl border-4" style="border-color: var(--theme-accent);">
            <img
              v-if="qrInfo?.qrcodes?.playQr"
              :src="qrInfo.qrcodes.playQr"
              alt="观众端二维码"
              class="block max-w-none aspect-square"
              style="width: min(52vh, 70vw, calc(19rem * var(--screen-media-scale)));"
            />
          </div>
          <div class="text-left space-y-4 max-w-lg">
            <div
              class="font-black"
              style="color: var(--theme-text); font-size: calc(clamp(1.8rem, 2.5vw, 2.5rem) * var(--screen-font-scale));"
            >
              已加入 {{ participants.length }} 人
            </div>
            <div class="text-lg font-mono break-all px-4 py-2 rounded-xl bg-black/45 border border-white/15" style="color: var(--theme-accent);">
              {{ qrInfo?.urls?.playUrl || "局域网链接加载中..." }}
            </div>
            <div class="flex flex-wrap gap-2 pt-2">
              <AvatarBadge
                v-for="p in participants.slice(-14)"
                :key="p.id"
                :photo="p.photo_now_path"
                :avatar="p.avatar"
                :name="p.nickname"
                size="md"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- 3. PHOTO CAROUSEL SLIDESHOW -->
      <div v-else-if="activeView === 'slideshow'" class="flex-1 flex flex-col items-center justify-center">
        <transition name="fade" mode="out-in">
          <div :key="currentSlide?.id || slideIdx" class="flex-1 w-full flex flex-col items-center justify-center">
            <div
              class="w-full aspect-[16/9] rounded-3xl border-2 overflow-hidden shadow-2xl backdrop-blur-md flex items-center justify-center relative transition-all duration-300"
              style="background: var(--theme-card); border-color: var(--theme-card-border); max-width: min(92vw, calc(62rem * var(--screen-media-scale))); max-height: 74vh;"
            >
              <!-- 两张照片左右并排 -->
              <div v-if="currentSlide?.photo_old_path && currentSlide?.photo_now_path" class="grid grid-cols-2 w-full h-full">
                <div class="relative h-full overflow-hidden border-r border-white/20">
                  <img :src="withBase(currentSlide.photo_now_path)" class="w-full h-full object-cover anim-kenburns" />
                  <span class="absolute top-4 left-4 px-4 py-1.5 rounded-full bg-black/60 text-lg font-bold text-amber-300">照片1</span>
                </div>
                <div class="relative h-full overflow-hidden">
                  <img :src="withBase(currentSlide.photo_old_path)" class="w-full h-full object-cover anim-kenburns" />
                  <span class="absolute top-4 right-4 px-4 py-1.5 rounded-full bg-black/60 text-lg font-bold text-emerald-300">照片2</span>
                </div>
              </div>
              <!-- Single photo -->
              <img
                v-else-if="currentSlide?.photo_now_path || currentSlide?.photo_old_path"
                :src="withBase(currentSlide.photo_now_path || currentSlide.photo_old_path)"
                class="w-full h-full object-cover anim-kenburns"
              />
              <!-- Fallback nostalgia card -->
              <div v-else class="flex flex-col items-center justify-center p-10 text-center">
                <div class="text-8xl mb-6">{{ currentSlide?.avatar || "📸" }}</div>
                <div class="text-4xl font-black" style="color: var(--theme-text);">{{ currentSlide?.note }}</div>
              </div>
            </div>
            <div class="mt-5">
              <span
                class="inline-block px-7 py-2.5 rounded-full font-bold backdrop-blur-md border"
                style="background: rgba(0,0,0,0.55); border-color: var(--theme-card-border); color: var(--theme-accent); font-size: calc(1.5rem * var(--screen-font-scale));"
              >
                {{ currentSlide?.title }}
              </span>
            </div>
          </div>
        </transition>
      </div>

      <!-- 4. HTML5 MINI-GAME IFRAME -->
      <div v-else-if="activeView === 'html5_game'" class="fixed inset-0 z-20 bg-black">
        <iframe
          :src="withBase(currentStage?.content_url || '/shared/demo-h5-game.html')"
          class="w-full h-full border-0"
          allow="autoplay; fullscreen"
        ></iframe>
      </div>

      <!-- 5. QUIZ OPEN / READY / CLOSED (3-BAND LAYOUT per SCREEN-LAYOUT.md §3) -->
      <div v-else-if="activeView === 'quiz-active'" class="flex-1 flex flex-col justify-between">
        <!-- Band 1: Question Stem + optional Photo-Guess image -->
        <div class="flex-1 flex flex-col items-center justify-center gap-4 text-center px-4 pb-6">
          <div v-if="currentStage?.round_no > 1" class="px-4 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-lg font-black">
            第 {{ currentStage.round_no }} 局
          </div>
          <div
            v-if="currentStage?.question_type === 'majority_choice'"
            class="px-6 py-2 rounded-full border-2 text-xl md:text-2xl font-black tracking-wide shadow-lg backdrop-blur-md"
            style="background: rgba(232, 62, 140, 0.25); border-color: var(--theme-accent); color: var(--theme-accent);"
          >
            👑 多数派获胜题 · 选择人数最多的选项全员加 +{{ currentStage.points || 10 }} 分（实时票数保密）
          </div>
          <div
            v-else-if="currentStage?.question_type === 'mutual_pick'"
            class="px-6 py-2 rounded-full border-2 text-xl md:text-2xl font-black tracking-wide shadow-lg backdrop-blur-md"
            style="background: rgba(236, 72, 153, 0.28); border-color: var(--theme-accent); color: var(--theme-accent);"
          >
            💞 心有灵犀 · 双向互选成功各得 +{{ currentStage.points || 20 }} 分（单向选择严格保密）
          </div>
          <div class="flex items-center justify-center gap-10 w-full">
            <!-- 题目图片完整显示，不裁切 -->
            <img
              v-if="currentStage?.photo_url"
              :src="withBase(currentStage.photo_url)"
              alt="题目图片"
              class="rounded-2xl object-contain border-4 shadow-2xl shrink-0"
              style="border-color: var(--theme-accent); max-width: 48vw; height: auto; width: auto; max-height: min(50vh, calc(40vh * var(--screen-media-scale)));"
            />
            <div class="flex flex-col items-center gap-6 min-w-0">
              <h2
                class="font-black leading-snug max-w-6xl transition-all duration-300"
                :style="{
                  color: 'var(--theme-text)',
                  textShadow: '0 4px 20px rgba(0,0,0,0.65)',
                  fontSize: `calc(clamp(2.4rem, ${currentStage?.photo_url ? '3.2vw' : '4.1vw'}, 4.25rem) * var(--screen-font-scale))`,
                }"
              >
                {{ currentStage?.question_text || currentStage?.title }}
              </h2>
              <!-- 题目音频：播放由主持人控制 -->
              <div
                v-if="currentStage?.audio_url"
                class="flex items-center gap-5 px-8 py-4 rounded-full border-2 backdrop-blur-md"
                style="background: var(--theme-card); border-color: var(--theme-accent); color: var(--theme-accent);"
              >
                <div class="flex items-end gap-1.5 h-12" :class="{ 'audio-playing': questionAudio.state === 'playing' }" aria-hidden="true">
                  <span v-for="n in 9" :key="n" class="audio-bar" :style="{ animationDelay: `${(n * 137) % 700}ms` }"></span>
                </div>
                <span class="font-black whitespace-nowrap" style="font-size: calc(clamp(1.5rem, 2vw, 2.1rem) * var(--screen-font-scale));">{{ AUDIO_LABEL[questionAudio.state] || "请听题" }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Band 2: Giant Color-Block Option Cards (optionally hidden while status === 'ready') -->
        <div
          v-if="(currentStage?.question_type === 'choice' || currentStage?.question_type === 'majority_choice') && currentStage?.hide_options_until_open && currentStage?.status === 'ready'"
          class="flex-1 flex flex-col items-center justify-center"
        >
          <div
            class="px-10 py-7 rounded-3xl border-2 backdrop-blur-md text-center space-y-2 shadow-2xl"
            style="background: var(--theme-card); border-color: var(--theme-accent);"
          >
            <div class="text-4xl md:text-5xl">⏳</div>
            <div
              class="font-black"
              style="color: var(--theme-accent); font-size: calc(clamp(1.85rem, 2.8vw, 2.75rem) * var(--screen-font-scale));"
            >
              主持人读题中 · 点击「开始」后揭晓选项
            </div>
          </div>
        </div>
        <div v-else-if="currentStage?.question_type === 'choice' || currentStage?.question_type === 'majority_choice'" class="flex-1 grid grid-cols-2 gap-5 items-center px-4">
          <div
            v-for="(opt, idx) in currentStage.options"
            :key="opt.id"
            class="h-full max-h-40 rounded-3xl flex items-center gap-5 px-7 py-3 shadow-2xl border-2 border-white/25"
            :style="{ background: OPTION_COLORS[idx % OPTION_COLORS.length] }"
          >
            <span
              class="w-16 h-16 rounded-2xl bg-black/25 flex items-center justify-center font-black text-white shrink-0"
              style="font-size: calc(1.85rem * var(--screen-font-scale));"
            >
              {{ opt.id }}
            </span>
            <span
              class="font-extrabold text-white truncate"
              style="font-size: calc(clamp(1.75rem, 2.6vw, 2.65rem) * var(--screen-font-scale));"
            >
              {{ opt.label }}
            </span>
          </div>
        </div>
        <div v-else-if="currentStage?.question_type === 'subjective' && currentStage?.scoring_mode === 'host_award'" class="flex-1 flex flex-col items-center justify-center gap-4">
          <div class="text-3xl font-bold" style="color: var(--theme-accent);">🎤 现场抢答 · 主持人实时加分</div>
          <div v-if="recentHostAwards.length" class="flex flex-wrap justify-center gap-4">
            <div
              v-for="aw in recentHostAwards.slice(0, 6)"
              :key="aw.id || aw.awarded_at"
              class="flex items-center gap-3 px-6 py-3 rounded-2xl border-2 shadow-xl backdrop-blur-md"
              style="background: var(--theme-card); border-color: var(--theme-accent);"
            >
              <AvatarBadge :photo="aw.photo_now_path" :avatar="aw.avatar" :name="aw.nickname" size="md" />
              <span class="text-2xl font-black" style="color: var(--theme-text);">{{ aw.nickname }}</span>
              <span class="text-3xl font-black text-emerald-400">+{{ aw.points }}</span>
            </div>
          </div>
        </div>
        <div v-else-if="currentStage?.question_type === 'mutual_pick'" class="flex-1 flex flex-col items-center justify-center gap-4">
          <div
            class="px-10 py-7 rounded-3xl border-2 backdrop-blur-md text-center space-y-2 shadow-2xl"
            style="background: var(--theme-card); border-color: var(--theme-accent);"
          >
            <div class="text-5xl md:text-6xl">💘</div>
            <div class="text-3xl md:text-4xl font-black" style="color: var(--theme-accent);">
              手机端选出 1 位心仪伙伴 · 双向奔赴即刻赢分
            </div>
            <div class="text-xl opacity-85" style="color: var(--theme-muted);">
              仅揭晓互相选中的组合，单向选择绝不公开
            </div>
          </div>
        </div>
        <div v-else class="flex-1 flex flex-col items-center justify-center">
          <div
            class="px-10 py-6 rounded-3xl border-2 backdrop-blur-md text-3xl md:text-4xl font-black"
            style="background: var(--theme-card); border-color: var(--theme-accent); color: var(--theme-accent);"
          >
            {{ currentStage?.question_type === "subjective" ? `⭐ 观众正在为「${currentStage.target_display_name || "表演者"}」打分 (${currentStage.vote_min}~${currentStage.vote_max}分)` : "✍️ 观众手机端填空作答中..." }}
          </div>
        </div>

        <!-- Band 3: Giant Countdown + Answered Count + Horizontal Avatar Strip -->
        <div class="flex-1 flex items-center justify-between px-6 pt-3">
          <div class="flex items-center gap-6">
            <div
              v-if="currentStage?.status === 'open' && currentStage?.question_type !== 'subjective'"
              class="w-28 h-28 md:w-32 md:h-32 rounded-full border-[6px] flex items-center justify-center font-black text-5xl md:text-6xl shadow-2xl"
              :style="{
                borderColor: countdownSec <= 5 ? '#F43F5E' : 'var(--theme-accent)',
                background: 'var(--theme-card)',
                color: countdownSec <= 5 ? '#FDA4AF' : 'var(--theme-accent)',
              }"
            >
              {{ countdownSec }}
            </div>
            <div
              v-else
              class="px-6 py-3 rounded-2xl border-2 text-2xl font-black"
              style="border-color: var(--theme-accent); background: var(--theme-card); color: var(--theme-accent);"
            >
              {{ stageStatusLabel(currentStage?.status) }}
            </div>
            <div>
              <div class="text-lg uppercase tracking-wider opacity-85" style="color: var(--theme-muted);">
                {{ currentStage?.question_type === "subjective" && currentStage?.scoring_mode === "audience_vote" ? "已打分人数" : "已作答人数" }}
              </div>
              <div class="text-5xl md:text-6xl font-black" style="color: var(--theme-text);">
                {{ stageProgress?.completedCount ?? 0 }}
                <span class="text-2xl opacity-65">/ {{ stageProgress?.totalParticipants || participants.length }}</span>
              </div>
            </div>
          </div>
          <!-- Horizontal Avatar Strip -->
          <div v-if="stageProgress?.recentCompleted?.length" class="hidden md:flex items-center gap-2.5 bg-black/40 px-5 py-3 rounded-full border border-white/15">
            <AvatarBadge
              v-for="r in stageProgress.recentCompleted.slice(-7)"
              :key="r.participant_id"
              :photo="r.photo_now_path"
              :avatar="r.avatar"
              :name="r.nickname"
              size="md"
            />
            <span v-if="stageProgress.completedCount > 7" class="text-lg font-black px-2" style="color: var(--theme-accent);">
              +{{ stageProgress.completedCount - 7 }}
            </span>
          </div>
        </div>
      </div>

      <!-- 6. QUIZ / SUBJECTIVE / GAME SETTLED -->
      <div v-else-if="activeView === 'stage-settled'" class="flex-1 flex flex-col justify-between">
        <!-- Subjective Audience Vote Award Banner -->
        <template v-if="currentStage?.type === 'question' && currentStage?.question_type === 'subjective' && currentStage?.scoring_mode === 'audience_vote'">
          <div class="flex-1 flex flex-col items-center justify-center text-center space-y-6">
            <div class="text-2xl font-bold tracking-widest" style="color: var(--theme-muted);">
              🎭 观众投票最终得分 · {{ lastSettlement?.targetDisplayName || currentStage.target_display_name }}
            </div>
            <div class="text-8xl md:text-9xl font-black anim-shimmer" style="color: var(--theme-accent);">
              {{ lastSettlement?.averageScore ?? "-" }} <span class="text-4xl">分</span>
            </div>
            <div
              class="px-8 py-4 rounded-2xl border-2 text-3xl font-black shadow-2xl"
              style="background: var(--theme-primary); border-color: var(--theme-accent); color: #fff;"
            >
              换算积分奖励：+{{ lastSettlement?.awardedPoints ?? 0 }} 分（共 {{ lastSettlement?.voteCount ?? 0 }} 人打分）
            </div>
          </div>
        </template>

        <!-- Majority Choice Settled: Reveal Winning Option(s) + Vote Distribution Bars -->
        <template v-else-if="currentStage?.type === 'question' && currentStage?.question_type === 'majority_choice'">
          <div class="flex flex-col items-center text-center pt-1">
            <div class="text-xl md:text-2xl font-black uppercase tracking-widest mb-2" style="color: var(--theme-accent);">
              {{ majorityResult.winningOptions.length > 1 ? "👑 并列第一 · 同享多数派胜利！" : "👑 多数派揭晓" }}
            </div>
            <div class="flex flex-wrap items-center justify-center gap-4">
              <div
                v-for="w in majorityResult.winnerLabels"
                :key="w"
                class="px-9 py-3.5 rounded-3xl text-3xl md:text-5xl font-black shadow-2xl border-2"
                style="background: var(--theme-primary); border-color: var(--theme-accent); color: #fff;"
              >
                {{ w }}
              </div>
              <div
                v-if="!majorityResult.winnerLabels.length"
                class="px-9 py-3.5 rounded-3xl text-3xl md:text-4xl font-black border-2"
                style="background: var(--theme-card); border-color: var(--theme-card-border); color: var(--theme-muted);"
              >
                本轮无人作答
              </div>
            </div>
            <div v-if="majorityResult.totalVotes > 0" class="mt-2.5 text-xl md:text-2xl font-extrabold" style="color: var(--theme-accent);">
              共 {{ majorityResult.winnerCount }} / {{ majorityResult.totalVotes }} 人站队多数派 · 每人 +{{ currentStage.points || 10 }} 分
            </div>
          </div>

          <!-- Vote Distribution Bar Chart -->
          <div class="flex-1 flex flex-col justify-center max-w-4xl w-full mx-auto space-y-3.5 py-4 px-2">
            <div
              v-for="(row, idx) in majorityResult.bars"
              :key="row.id"
              class="rounded-2xl border-2 px-5 py-3.5 backdrop-blur-md transition-all duration-500"
              :class="row.isWinner ? 'scale-[1.01] shadow-2xl' : 'opacity-65'"
              :style="{
                background: 'var(--theme-card)',
                borderColor: row.isWinner ? 'var(--theme-accent)' : 'var(--theme-card-border)',
              }"
            >
              <div class="flex items-center justify-between gap-4 mb-2">
                <div class="flex items-center gap-3 min-w-0">
                  <span
                    class="w-11 h-11 rounded-xl flex items-center justify-center text-2xl font-black text-white shrink-0"
                    :style="{ background: OPTION_COLORS[idx % OPTION_COLORS.length] }"
                  >{{ row.id }}</span>
                  <span class="text-2xl md:text-3xl font-extrabold truncate" style="color: var(--theme-text);">{{ row.label }}</span>
                  <span
                    v-if="row.isWinner"
                    class="px-3 py-0.5 rounded-full text-sm font-black shrink-0"
                    style="background: var(--theme-accent); color: #1a0b0e;"
                  >👑 胜出</span>
                </div>
                <div class="text-2xl md:text-3xl font-black shrink-0 tabular-nums" :style="{ color: row.isWinner ? 'var(--theme-accent)' : 'var(--theme-muted)' }">
                  {{ row.count }} 票 <span class="text-lg opacity-80">({{ row.pct }}%)</span>
                </div>
              </div>
              <div class="w-full h-5 rounded-full bg-black/45 overflow-hidden p-0.5">
                <div
                  class="h-full rounded-full transition-all duration-700"
                  :style="{
                    width: Math.max(row.count > 0 ? 4 : 0, row.pct) + '%',
                    background: row.isWinner
                      ? 'linear-gradient(90deg, var(--theme-primary), var(--theme-accent))'
                      : OPTION_COLORS[idx % OPTION_COLORS.length],
                  }"
                ></div>
              </div>
            </div>
          </div>

          <!-- Compact Awarded Winners Strip -->
          <div v-if="(lastSettlement?.topAwarded || []).length" class="flex flex-wrap items-center justify-center gap-3 pb-1">
            <div
              v-for="item in (lastSettlement?.topAwarded || []).slice(0, 6)"
              :key="item.participant_id"
              class="flex items-center gap-2 px-4 py-1.5 rounded-full border backdrop-blur-md"
              style="background: var(--theme-card); border-color: var(--theme-card-border);"
            >
              <AvatarBadge :photo="item.photo_now_path" :avatar="item.avatar" :name="item.nickname" size="sm" />
              <span class="text-lg font-bold" style="color: var(--theme-text);">{{ item.nickname }}</span>
              <span class="text-lg font-black text-emerald-400">+{{ item.score_awarded }}</span>
            </div>
          </div>
        </template>

        <!-- Mutual Pick Settled: Reveal ONLY Mutual Matched Pairs -->
        <template v-else-if="currentStage?.type === 'question' && currentStage?.question_type === 'mutual_pick'">
          <div class="flex flex-col items-center text-center pt-1 space-y-2">
            <div class="text-xl md:text-2xl font-black tracking-widest" style="color: var(--theme-accent);">
              💞 心有灵犀 · 双向奔赴揭晓 💞
            </div>
            <h2 class="text-3xl md:text-4xl font-black max-w-5xl" style="color: var(--theme-text);">
              {{ currentStage.question_text || currentStage.title }}
            </h2>
            <div v-if="mutualPickResult.pairs.length > 0" class="text-2xl md:text-3xl font-extrabold" style="color: var(--theme-accent);">
              共配对成功 {{ mutualPickResult.pairs.length }} 对（{{ mutualPickResult.pairs.length * 2 }} 人）· 每人 +{{ currentStage.points || 20 }} 分
            </div>
          </div>

          <div v-if="mutualPickResult.pairs.length > 0" class="flex-1 flex items-center justify-center py-4 px-2 overflow-hidden">
            <div
              class="grid gap-5 w-full max-w-6xl"
              :class="mutualPickResult.pairs.length === 1 ? 'grid-cols-1 max-w-2xl' : mutualPickResult.pairs.length <= 4 ? 'grid-cols-2' : 'grid-cols-3'"
            >
              <div
                v-for="pair in mutualPickResult.pairs.slice(0, 9)"
                :key="pair.pairKey"
                class="rounded-3xl border-2 px-6 py-5 backdrop-blur-md shadow-2xl flex items-center justify-between gap-4"
                style="background: var(--theme-card); border-color: var(--theme-accent);"
              >
                <div class="flex flex-col items-center text-center min-w-0 flex-1">
                  <AvatarBadge :photo="pair.a.photo_now_path" :avatar="pair.a.avatar" :name="pair.a.nickname" size="lg" />
                  <div class="mt-2 text-2xl font-black truncate w-full" style="color: var(--theme-text);">{{ pair.a.nickname }}</div>
                  <div v-if="pair.a.seq_no" class="text-sm font-mono opacity-75" style="color: var(--theme-muted);">#{{ pair.a.seq_no }}</div>
                </div>

                <div class="flex flex-col items-center shrink-0 px-2">
                  <div class="text-4xl md:text-5xl">💘</div>
                  <div class="mt-1 px-3 py-0.5 rounded-full text-sm font-black" style="background: var(--theme-primary); color: #fff;">
                    +{{ pair.points || currentStage.points || 20 }}分
                  </div>
                </div>

                <div class="flex flex-col items-center text-center min-w-0 flex-1">
                  <AvatarBadge :photo="pair.b.photo_now_path" :avatar="pair.b.avatar" :name="pair.b.nickname" size="lg" />
                  <div class="mt-2 text-2xl font-black truncate w-full" style="color: var(--theme-text);">{{ pair.b.nickname }}</div>
                  <div v-if="pair.b.seq_no" class="text-sm font-mono opacity-75" style="color: var(--theme-muted);">#{{ pair.b.seq_no }}</div>
                </div>
              </div>
            </div>
          </div>

          <div v-else class="flex-1 flex flex-col items-center justify-center text-center space-y-4">
            <div class="text-7xl">🙈</div>
            <div class="text-4xl md:text-5xl font-black" style="color: var(--theme-accent);">
              大家太含蓄啦！本轮擦肩而过 0 对
            </div>
            <div class="text-xl opacity-80" style="color: var(--theme-muted);">
              所有单向选择均已严格保密，下一轮大胆出击！
            </div>
          </div>
        </template>

        <!-- Choice / Fill-in-blank Settled -->
        <template v-else-if="currentStage?.type === 'question'">
          <div class="flex flex-col items-center text-center pt-2">
            <div class="text-xl font-bold uppercase tracking-widest mb-2" style="color: var(--theme-muted);">正确答案</div>
            <div
              class="px-10 py-4 rounded-3xl text-4xl md:text-6xl font-black shadow-2xl border-2"
              style="background: var(--theme-primary); border-color: var(--theme-accent); color: #fff;"
            >
              {{ formatCorrectAnswer(currentStage) }}
            </div>
            <div v-if="lastSettlement?.correctCount !== undefined" class="mt-3 text-2xl md:text-3xl font-extrabold" style="color: var(--theme-accent);">
              本轮答对 {{ lastSettlement.correctCount }} / {{ lastSettlement.answeredCount }} 人
            </div>
          </div>
          <div class="flex-1 flex flex-col justify-center max-w-3xl w-full mx-auto space-y-3 pt-4">
            <div
              v-for="(item, idx) in (lastSettlement?.topAwarded || []).slice(0, 5)"
              :key="item.participant_id"
              class="flex items-center justify-between px-6 py-3.5 rounded-2xl border-2 backdrop-blur-md"
              style="background: var(--theme-card); border-color: var(--theme-card-border);"
            >
              <div class="flex items-center gap-4">
                <span class="text-3xl font-black w-10 text-center" style="color: var(--theme-accent);">#{{ idx + 1 }}</span>
                <AvatarBadge :photo="item.photo_now_path" :avatar="item.avatar" :name="item.nickname" size="md" />
                <span class="text-2xl md:text-3xl font-extrabold" style="color: var(--theme-text);">{{ item.nickname }}</span>
              </div>
              <span class="text-2xl md:text-3xl font-black" style="color: var(--theme-accent);">+{{ item.score_awarded }} 分</span>
            </div>
          </div>
        </template>

        <!-- Game Settled (Classic Match or Photo Duel) -->
        <template v-else-if="currentStage?.type === 'game'">
          <div class="text-center mb-4">
            <div class="text-4xl md:text-5xl font-black" style="color: var(--theme-accent);">🏆 {{ currentStage.title }} · 本局战报</div>
          </div>
          <div class="flex-1 flex flex-col justify-center max-w-4xl w-full mx-auto space-y-3">
            <div
              v-for="r in (lastSettlement?.rankings || []).slice(0, 5)"
              :key="r.participant_id"
              class="flex items-center justify-between px-6 py-4 rounded-2xl border-2 backdrop-blur-md"
              :style="{
                background: 'var(--theme-card)',
                borderColor: r.rank <= 3 ? 'var(--theme-accent)' : 'var(--theme-card-border)',
              }"
            >
              <div class="flex items-center gap-4">
                <span v-if="currentStage.game_subtype !== 'match_classic'" class="text-3xl font-black w-10 text-center" style="color: var(--theme-accent);">#{{ r.rank }}</span>
                <AvatarBadge :photo="r.photo_now_path" :avatar="r.avatar" :name="r.nickname" size="lg" />
                <div>
                  <div class="text-2xl md:text-3xl font-extrabold" style="color: var(--theme-text);">{{ r.nickname }}</div>
                  <div class="text-base opacity-80" style="color: var(--theme-muted);">
                    {{ currentStage.game_subtype === "match_classic" ? `配对 ${r.correct_count} 对 · 用时 ${Math.round(r.elapsed_ms / 1000)} 秒` : `抢答命中 ${r.correct_count} 对` }}
                  </div>
                </div>
              </div>
              <span class="text-3xl font-black" style="color: var(--theme-accent);">+{{ r.score_awarded }} 分</span>
            </div>
          </div>
        </template>
      </div>

      <!-- 7. CLASSIC MATCH PROGRESS (SCREEN-LAYOUT.md §5) -->
      <div v-else-if="activeView === 'match-classic'" class="flex-1 flex flex-col items-center justify-center text-center space-y-7">
        <div class="text-3xl font-bold tracking-widest" style="color: var(--theme-muted);">{{ currentStage?.title }} · {{ currentStage?.status === "open" ? "手机作答中" : currentStage?.status === "ready" ? "准备开始" : "已截止" }}</div>
        <div v-if="currentStage" class="text-2xl md:text-3xl font-bold" style="color: var(--theme-text);">
          {{ matchPreset(currentStage.group_count).pairs }} 对 · 每对 {{ currentStage.points }} 分 · 最高 {{ currentStage.score_cap }} 分 ·
          {{ currentStage.status === "open" ? `剩余 ${countdownSec} 秒` : `限时 ${currentStage.time_limit_sec} 秒` }}
        </div>
        <div class="text-7xl md:text-8xl font-black" style="color: var(--theme-accent);">
          已完成 {{ stageProgress?.completedCount ?? 0 }}
          <span class="text-4xl opacity-60" style="color: var(--theme-text);">/ {{ stageProgress?.totalParticipants || participants.length }} 人</span>
        </div>
        <div class="w-full max-w-3xl h-7 rounded-full bg-black/45 border border-white/20 overflow-hidden p-1.5">
          <div
            class="h-full rounded-full transition-all duration-700"
            :style="{
              width: classicPct + '%',
              background: 'linear-gradient(90deg, var(--theme-primary), var(--theme-accent))',
            }"
          ></div>
        </div>
        <div class="flex flex-wrap justify-center gap-3.5 max-w-4xl">
          <div
            v-for="p in participants.slice(0, 24)"
            :key="p.id"
            class="transition-all duration-500 rounded-full p-0.5 border-2"
            :class="completedSet.has(p.id) ? 'opacity-100 scale-105' : 'opacity-30 grayscale scale-90'"
            :style="{ borderColor: completedSet.has(p.id) ? 'var(--theme-accent)' : 'rgba(255,255,255,0.2)' }"
          >
            <AvatarBadge :photo="p.photo_now_path" :avatar="p.avatar" :name="p.nickname" size="lg" />
          </div>
        </div>
      </div>

      <!-- 8. PHOTO DUEL RACE (SCREEN-LAYOUT.md §6, max 8 pairs per page) -->
      <div v-else-if="activeView === 'match-photo-duel'" class="flex-1 flex flex-col">
        <div class="flex items-center justify-between mb-4">
          <div class="text-3xl md:text-4xl font-black" style="color: var(--theme-text);">
            📸 {{ currentStage?.title }}（已解出 {{ stageProgress?.solvedCount ?? 0 }} / {{ stageProgress?.totalPairs ?? 0 }}）
          </div>
          <div class="flex items-center gap-3">
            <div
              v-for="st in (stageProgress?.standings || []).slice(0, 3)"
              :key="st.participant_id"
              class="px-4 py-1.5 rounded-xl font-black text-xl border flex items-center gap-2"
              style="background: var(--theme-card); border-color: var(--theme-accent); color: var(--theme-accent);"
            >
              <span>{{ st.nickname }}</span>
              <span>{{ st.count }}分</span>
            </div>
          </div>
        </div>
        <div class="flex-1 grid grid-cols-2 gap-8 items-center">
          <!-- Left column: Old Photos -->
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div
              v-for="pair in duelPagePairs"
              :key="'L-' + pair.pairId"
              class="rounded-2xl p-3 text-center border-2 transition-all duration-500 flex flex-col items-center justify-center"
              :class="claimMap[pair.pairId] ? 'opacity-30 grayscale scale-95' : 'shadow-xl'"
              style="background: var(--theme-card); border-color: var(--theme-card-border);"
            >
              <img v-if="pair.leftPhoto" :src="withBase(pair.leftPhoto)" class="w-24 h-24 md:w-28 md:h-28 rounded-xl object-cover mb-2" />
              <div v-else class="text-5xl md:text-6xl my-3">{{ pair.leftEmoji }}</div>
              <div class="text-base font-bold truncate w-full" style="color: var(--theme-muted);">
                {{ claimMap[pair.pairId] ? `✓ ${claimMap[pair.pairId].nickname}` : pair.leftLabel }}
              </div>
            </div>
          </div>
          <!-- Right column: Current Photos / Names -->
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div
              v-for="pair in duelRightShuffled"
              :key="'R-' + pair.pairId"
              class="rounded-2xl p-3 text-center border-2 transition-all duration-500 flex flex-col items-center justify-center"
              :class="claimMap[pair.pairId] ? 'opacity-30 grayscale scale-95' : 'shadow-xl'"
              style="background: var(--theme-card); border-color: var(--theme-card-border);"
            >
              <img v-if="pair.rightPhoto" :src="withBase(pair.rightPhoto)" class="w-24 h-24 md:w-28 md:h-28 rounded-xl object-cover mb-2" />
              <div v-else class="text-5xl md:text-6xl my-3">{{ pair.rightEmoji }}</div>
              <div class="text-lg font-extrabold truncate w-full" style="color: var(--theme-accent);">
                {{ pair.rightLabel }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 9. LOTTERY STAGE -->
      <LotteryStage
        v-else-if="activeView === 'lottery'"
        ref="lotteryStageRef"
        :round="currentLotteryRound"
        @trigger-draw="triggerScreenLotteryDraw"
        @draw-finished="(r) => (currentLotteryRound = r)"
        @played="reportLotteryPlayed"
        :can-execute="lotteryCanExecute"
      />

      <!-- 10. LEADERBOARD -->
      <LeaderboardView
        v-else-if="activeView === 'leaderboard'"
        :mode="session?.leaderboard_mode || 'individual'"
        :leaderboard="leaderboard"
      />
    </div>

    <!-- SPOTLIGHT PICK FULLSCREEN OVERLAY -->
    <transition name="fade">
      <div
        v-if="spotlightWinner"
        class="fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-md"
        @click="spotlightWinner = null"
      >
        <div
          class="px-14 py-12 rounded-3xl border-4 text-center shadow-[0_0_90px_rgba(245,196,81,0.55)] space-y-5"
          style="background: var(--theme-surface); border-color: var(--theme-accent);"
        >
          <div class="text-2xl font-bold tracking-widest" style="color: var(--theme-accent);">✨ 随机点名幸运儿 ✨</div>
          <div class="flex justify-center">
            <AvatarBadge
              :photo="spotlightWinner.photo_now_path"
              :avatar="spotlightWinner.avatar"
              :name="spotlightWinner.nickname"
              size="2xl"
            />
          </div>
          <div class="text-6xl md:text-7xl font-black" style="color: var(--theme-text);">{{ spotlightWinner.nickname }}</div>
          <div v-if="spotlightPoints > 0" class="text-2xl font-black text-emerald-400">获得点名奖励 +{{ spotlightPoints }} 分！</div>
        </div>
      </div>
    </transition>

    <!-- DANMAKU FLOATING OVERLAY -->
    <ToastContainer />
    <DanmakuLayer
      ref="danmakuRef"
      :mode="session?.danmaku_display_mode || 'half_screen'"
      :min-concurrency="session?.danmaku_min_concurrency || 3"
      :max-concurrency="session?.danmaku_max_concurrency || 8"
      @shake="triggerShake"
    />
  </div>
</template>

<script setup>
import AmbientStage from "./components/AmbientStage.vue";
import ScreenMenu from "./components/ScreenMenu.vue";
import ToastContainer from "@shared/components/ToastContainer.vue";
import EventLogo from "@shared/components/EventLogo.vue";
import { showToast } from "@shared/toast.js";
import { matchPreset } from "@shared/matchGame.js";
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import confetti from "canvas-confetti";
import { applyThemeToRoot, backgroundFitClass, themeVeil, THEME_PRESETS } from "@shared/theme.js";
import { createSocket, emitAck, resolveSessionId, apiFetch } from "@shared/socket.js";
import { withBase } from "@shared/basePath.js";
import { playSound, setMuted } from "@shared/sound.js";
import { useQuestionAudio } from "./questionAudio.js";
import ParticleCanvas from "@shared/components/ParticleCanvas.vue";
import AvatarBadge from "@shared/components/AvatarBadge.vue";
import DanmakuLayer from "./components/DanmakuLayer.vue";
import LotteryStage from "./components/LotteryStage.vue";
import LeaderboardView from "./components/LeaderboardView.vue";

const OPTION_COLORS = ["#E11D48", "#2563EB", "#D97706", "#059669", "#7C3AED", "#0891B2"];

const sessionId = ref(null);
const session = ref(null);
const theme = ref({ ...THEME_PRESETS.crimson, idle_title_text: "乐聚互动", idle_subtitle_text: "LeParty · 乐聚多屏互动平台", effects: ["particles", "parallax_zoom", "shimmer"] });
const currentStage = ref(null);
const stageProgress = ref(null);
const slides = ref([]);
const slideIdx = ref(0);
const participants = ref([]);
const leaderboard = ref({ individual: [], grouped: [] });
const currentLotteryRound = ref(null);
const lastSettlement = ref(null);
const recentHostAwards = ref([]);
const qrInfo = ref(null);
const countdownSec = ref(0);
const spotlightWinner = ref(null);
const spotlightPoints = ref(0);
const muted = ref(false);
const shaking = ref(false);

const danmakuRef = ref(null);
const lotteryStageRef = ref(null);

let socket = null;
let countdownTimer = null;
let slideTimer = null;
let spotlightTimer = null;

function hasEffect(k) {
  return Array.isArray(theme.value?.effects) ? theme.value.effects.includes(k) : true;
}

const activeView = computed(() => {
  const override = session.value?.screen_view_override;
  if (override === "standby") return "standby";
  if (override === "leaderboard") return "leaderboard";
  if (override === "qrcode") return "qrcode";
  if (override === "lottery" && currentLotteryRound.value) return "lottery";

  const st = currentStage.value;
  if (!st || st.status === "idle") return "standby";
  if (st.type === "content") return st.content_mode === "html5_game" ? "html5_game" : "slideshow";
  if (st.type === "lottery") return "lottery";
  if (st.status === "settled") return "stage-settled";
  if (st.type === "question") return "quiz-active";
  if (st.type === "game") {
    return st.game_subtype === "match_photo_duel" ? "match-photo-duel" : "match-classic";
  }
  return "standby";
});

const currentSlide = computed(() => slides.value[slideIdx.value % Math.max(1, slides.value.length)] || null);

const completedSet = computed(() => new Set(stageProgress.value?.completedParticipantIds || []));
const classicPct = computed(() => {
  const total = stageProgress.value?.totalParticipants || participants.value.length || 1;
  return Math.min(100, Math.round(((stageProgress.value?.completedCount || 0) / total) * 100));
});

const claimMap = computed(() => {
  const m = {};
  for (const c of stageProgress.value?.claims || []) m[c.pair_id] = c;
  return m;
});

const duelPagePairs = computed(() => (stageProgress.value?.pairs || []).slice(0, 8));
const duelRightShuffled = computed(() => {
  const arr = [...duelPagePairs.value];
  // Deterministic visual shuffle so left and right don't line up horizontally
  return arr.sort((a, b) => (a.rightLabel || "").localeCompare(b.rightLabel || ""));
});

const majorityResult = computed(() => {
  const st = currentStage.value;
  if (!st || st.question_type !== "majority_choice") {
    return { winningOptions: [], winnerLabels: [], totalVotes: 0, winnerCount: 0, bars: [] };
  }
  const settleMatch = lastSettlement.value?.stageId === st.id ? lastSettlement.value : null;
  const optionCounts = settleMatch?.optionCounts || stageProgress.value?.optionCounts || {};
  let winningOptions = settleMatch?.winningOptions || stageProgress.value?.winningOptions || st.winning_options;
  if (!Array.isArray(winningOptions)) {
    try {
      const parsed = JSON.parse(st.correct_answer || "[]");
      winningOptions = Array.isArray(parsed) ? parsed : [];
    } catch {
      winningOptions = [];
    }
  }
  const winSet = new Set(winningOptions);
  const options = Array.isArray(st.options) ? st.options : [];
  const totalVotes = settleMatch?.answeredCount ?? Object.values(optionCounts).reduce((s, n) => s + Number(n || 0), 0);
  const bars = options.map((opt) => {
    const count = Number(optionCounts[opt.id] || 0);
    const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
    return {
      id: opt.id,
      label: opt.label,
      count,
      pct,
      isWinner: winSet.has(opt.id),
    };
  });
  const winnerLabels = winningOptions.map((id) => {
    const opt = options.find((o) => o.id === id);
    return opt ? `${opt.id} · ${opt.label}` : id;
  });
  const winnerCount = settleMatch?.correctCount ?? bars.filter((b) => b.isWinner).reduce((s, b) => s + b.count, 0);
  return { winningOptions, winnerLabels, totalVotes, winnerCount, bars };
});

const mutualPickResult = computed(() => {
  const st = currentStage.value;
  if (!st || st.question_type !== "mutual_pick") {
    return { pairs: [] };
  }
  const settleMatch = lastSettlement.value?.stageId === st.id ? lastSettlement.value : null;
  let pairs = settleMatch?.matchedPairs || stageProgress.value?.matchedPairs || st.matched_pairs;
  if (!Array.isArray(pairs)) {
    try {
      const parsed = JSON.parse(st.correct_answer || "[]");
      pairs = Array.isArray(parsed) ? parsed : [];
    } catch {
      pairs = [];
    }
  }
  return { pairs };
});

function stageStatusLabel(st) {
  return { ready: "准备就绪", open: "进行中", closed: "已截止", settled: "已结算" }[st] || "待机";
}

function formatCorrectAnswer(stage) {
  if (!stage) return "";
  if (stage.question_type === "choice") {
    const opt = (stage.options || []).find((o) => o.id === stage.correct_answer);
    return opt ? `${opt.id} · ${opt.label}` : stage.correct_answer;
  }
  try {
    const arr = JSON.parse(stage.correct_answer);
    if (Array.isArray(arr)) return arr.join(" / ");
  } catch {}
  return stage.correct_answer || "";
}

function syncCountdown() {
  if (countdownTimer) clearInterval(countdownTimer);
  const st = currentStage.value;
  if (!st || st.status !== "open" || !st.opened_at || !st.time_limit_sec) {
    countdownSec.value = st?.time_limit_sec || 0;
    return;
  }
  const update = () => {
    const elapsed = (Date.now() - Date.parse(st.opened_at)) / 1000;
    countdownSec.value = Math.max(0, Math.ceil(st.time_limit_sec - elapsed));
  };
  update();
  countdownTimer = setInterval(update, 300);
}

function hydrate(data) {
  if (!data) return;
  if (data.session) session.value = data.session;
  if (data.theme) {
    theme.value = data.theme;
    applyThemeToRoot(data.theme);
  }
  if (data.currentStage !== undefined) currentStage.value = data.currentStage;
  if (data.stageProgress !== undefined) {
    stageProgress.value = data.stageProgress;
    if (data.stageProgress?.awards) recentHostAwards.value = data.stageProgress.awards;
  }
  if (data.slides) slides.value = data.slides;
  if (data.participants) participants.value = data.participants;
  if (data.leaderboard) leaderboard.value = data.leaderboard;
  if (data.currentLotteryRound !== undefined) currentLotteryRound.value = data.currentLotteryRound;
  syncCountdown();
}

// 题目音频：离开答题画面（含结算）时自动停止
const { audio: questionAudio, control: controlQuestionAudio } = useQuestionAudio(
  computed(() => (activeView.value === "quiz-active" && currentStage.value?.audio_url ? currentStage.value : null)),
  muted,
  (stageId, state) => socket?.emit("stage:media_status", { sessionId: sessionId.value, stageId, state })
);
const AUDIO_LABEL = { playing: "正在播放，请听题", blocked: "请点一下大屏画面以开启声音", error: "音频无法播放" };

function toggleMute() {
  muted.value = !muted.value;
  setMuted(muted.value);
}

// 待机氛围画面（URL 带 ?demo=title|fire|finale|bonfire|balloons 时仅当前页生效，不改服务端配置）
const AMBIENT_MODES = ["title", "fire", "finale", "bonfire", "balloons"];
const demoParam = new URLSearchParams(location.search).get("demo");
const ambientOverride = ref(AMBIENT_MODES.includes(demoParam) ? demoParam : "");
const ambient = ref({ config: { mode: ambientOverride.value || "title" }, people: [] });
const ambientMode = computed(() => ambientOverride.value || ambient.value.config.mode || "title");
async function loadAmbient() {
  if (!sessionId.value) return;
  try {
    ambient.value = await apiFetch(`/api/sessions/${sessionId.value}/ambient`);
  } catch { /* 保持现状 */ }
}
// 篝火状态由服务端保存，大屏刷新后能接上
const campfire = ref({ status: "idle", percent: 0, taps: 0 });
function campfireControl(action) {
  socket.emit("campfire:control", { sessionId: sessionId.value, action });
}
function loadCampfire() {
  socket.emit("campfire:state", { sessionId: sessionId.value }, (r) => r?.ok && (campfire.value = r));
}
function setAmbient(mode) {
  ambientOverride.value = "";
  socket.emit("screen:ambient", { sessionId: sessionId.value, mode });
}

// 右下角二维码开关，记在本机，刷新后保持
const cornerQr = ref(localStorage.getItem("partylive:screen:cornerQr") === "1");
function toggleCornerQr() {
  cornerQr.value = !cornerQr.value;
  localStorage.setItem("partylive:screen:cornerQr", cornerQr.value ? "1" : "0");
  if (cornerQr.value && !qrInfo.value) loadQr();
}

function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
  else document.exitFullscreen?.();
}

function triggerShake() {
  shaking.value = true;
  setTimeout(() => { shaking.value = false; }, 500);
}

async function triggerScreenLotteryDraw(roundId) {
  if (!socket || !sessionId.value) return;
  const resp = await emitAck(socket, "lottery:draw", {
    sessionId: sessionId.value,
    lotteryRoundId: roundId,
    triggeredBy: "screen",
  });
  if (!resp?.ok) showToast(resp?.error || "开奖失败", "error");
}

// 中奖名单公布前只发给登录过员工账号的大屏
const lotteryCanExecute = ref(true);
async function registerLotteryScreen() {
  if (!socket) return;
  const token = localStorage.getItem("partylive:staff:admin:token") || localStorage.getItem("partylive:staff:host:token");
  const resp = await emitAck(socket, "lottery:screen_ready", { token });
  lotteryCanExecute.value = !!resp?.ok;
}

// 演完了，请服务端向全场公布
async function reportLotteryPlayed(payload) {
  await emitAck(socket, "lottery:draw:played", payload);
}

async function loadQr() {
  if (!sessionId.value) return;
  try {
    qrInfo.value = await apiFetch(`/api/sessions/${sessionId.value}/qrcode`);
  } catch {}
}

onMounted(async () => {
  sessionId.value = await resolveSessionId();
  if (!sessionId.value) return;
  loadQr();

  slideTimer = setInterval(() => {
    if (activeView.value === "slideshow" && slides.value.length > 1) {
      slideIdx.value = (slideIdx.value + 1) % slides.value.length;
    }
  }, 6000);

  socket = createSocket();
  socket.on("connect", async () => {
    const resp = await emitAck(socket, "session:join", { sessionId: sessionId.value, role: "screen" });
    if (resp?.ok) hydrate(resp);
    registerLotteryScreen();
    loadAmbient();
  });

  socket.on("session:state", (data) => hydrate(data));
  socket.on("theme:updated", (t) => {
    theme.value = t;
    applyThemeToRoot(t);
  });
  socket.on("participant:joined", ({ participants: list }) => {
    if (list) participants.value = list;
  });
  socket.on("screen:view_changed", ({ view }) => {
    if (session.value) session.value.screen_view_override = view;
    if (view === "qrcode") loadQr();
  });
  socket.on("slideshow:changed", ({ index }) => {
    slideIdx.value = Number(index) || 0;
  });

  socket.on("stage:change", ({ stage, stageProgress: prog, currentLotteryRound: lr, settlement }) => {
    currentStage.value = stage;
    stageProgress.value = prog;
    if (prog?.awards) recentHostAwards.value = prog.awards;
    if (lr !== undefined) currentLotteryRound.value = lr;
    if (settlement) lastSettlement.value = settlement;
    else if (stage?.status !== "settled") lastSettlement.value = null;
    if (session.value) session.value.screen_view_override = "";
    syncCountdown();
  });

  socket.on("stage:media", controlQuestionAudio);
  socket.on("question:progress", (p) => {
    stageProgress.value = { ...(stageProgress.value || {}), completedCount: p.answeredCount, completedParticipantIds: p.completedParticipantIds, recentCompleted: p.recentCompleted, totalParticipants: p.totalParticipants };
  });
  socket.on("subjective:vote:progress", (p) => {
    stageProgress.value = { ...(stageProgress.value || {}), completedCount: p.voteCount, completedParticipantIds: p.completedParticipantIds, totalParticipants: p.totalParticipants };
  });
  socket.on("subjective:host_award", (aw) => {
    recentHostAwards.value = [aw, ...recentHostAwards.value].slice(0, 12);
    playSound("ding");
    confetti({ particleCount: 35, spread: 55, origin: { y: 0.7 } });
  });
  socket.on("game:progress", (p) => {
    stageProgress.value = { ...(stageProgress.value || {}), completedCount: p.completedCount, completedParticipantIds: p.completedParticipantIds, recentCompleted: p.recentCompleted, totalParticipants: p.totalParticipants };
  });
  socket.on("game:claim:result", (res) => {
    stageProgress.value = { ...(stageProgress.value || {}), solvedCount: res.solvedCount, totalPairs: res.totalPairs, claims: res.claims, standings: res.standings };
    playSound("ding");
  });
  socket.on("stage:settled", (payload) => {
    lastSettlement.value = payload;
    if (payload.stage) currentStage.value = payload.stage;
    if (payload.fullLeaderboard) leaderboard.value = payload.fullLeaderboard;
    playSound("fanfare");
    confetti({ particleCount: 75, spread: 80, origin: { y: 0.6 } });
  });

  socket.on("leaderboard:mode_changed", ({ mode, leaderboard: lb }) => {
    if (session.value) session.value.leaderboard_mode = mode;
    if (lb) leaderboard.value = lb;
  });
  socket.on("leaderboard:updated", ({ mode, leaderboard: lb }) => {
    if (session.value && mode) session.value.leaderboard_mode = mode;
    if (lb) leaderboard.value = lb;
  });

  socket.on("spotlight:pick", ({ participant, pointsAwarded }) => {
    spotlightWinner.value = participant;
    spotlightPoints.value = pointsAwarded || 0;
    playSound("fanfare");
    confetti({ particleCount: 90, spread: 85, origin: { y: 0.5 } });
    if (spotlightTimer) clearTimeout(spotlightTimer);
    spotlightTimer = setTimeout(() => { spotlightWinner.value = null; }, 5500);
  });

  socket.on("lottery:round_changed", ({ round }) => {
    currentLotteryRound.value = round;
    if (session.value) session.value.screen_view_override = "lottery";
  });
  socket.on("lottery:updated", ({ round }) => {
    if (currentLotteryRound.value?.id === round?.id || !currentLotteryRound.value) {
      currentLotteryRound.value = round;
    }
  });
  socket.on("lottery:draw:start", async (start) => {
    if (session.value) session.value.screen_view_override = "lottery";
    currentLotteryRound.value = start.round;
    await nextTick();
    lotteryStageRef.value?.startDraw(start);
  });
  socket.on("lottery:draw:result", async (drawResult) => {
    if (session.value) session.value.screen_view_override = "lottery";
    if (!currentLotteryRound.value || currentLotteryRound.value.id !== drawResult.lotteryRoundId) {
      currentLotteryRound.value = drawResult.round;
    }
    await nextTick();
    lotteryStageRef.value?.showResult(drawResult);
  });
  // 在本浏览器登录员工账号后，回到大屏即可开奖
  window.addEventListener("focus", registerLotteryScreen);
  window.addEventListener("storage", registerLotteryScreen);

  socket.on("ambient:updated", loadAmbient);
  socket.on("campfire:update", (view) => (campfire.value = view));
  socket.on("connect", () => setTimeout(loadCampfire, 500));
  // 有人加入时更新出场名单
  socket.on("participant:joined", loadAmbient);
  socket.on("lottery:open_gate", () => lotteryStageRef.value?.openGate());

  socket.on("danmaku:new", (item) => {
    danmakuRef.value?.enqueue(item);
  });
  socket.on("danmaku:display_mode_changed", ({ mode }) => {
    if (session.value) session.value.danmaku_display_mode = mode;
  });
});

onBeforeUnmount(() => {
  if (countdownTimer) clearInterval(countdownTimer);
  if (slideTimer) clearInterval(slideTimer);
  if (spotlightTimer) clearTimeout(spotlightTimer);
  socket?.disconnect();
});
</script>

<style scoped>
.audio-bar {
  width: 0.45rem;
  height: 22%;
  border-radius: 999px;
  background: currentColor;
}
.audio-playing .audio-bar { animation: audioBar 0.9s ease-in-out infinite alternate; }
@keyframes audioBar {
  from { height: 18%; }
  to { height: 100%; }
}
</style>
