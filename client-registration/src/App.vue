<template>
  <div class="min-h-screen h-[100dvh] lp-stage-bg text-[#F3F5FB] flex flex-col max-w-lg mx-auto border-x border-[#253352]/70 shadow-2xl">
    <!-- Top Header with Disco-Ball Brand Icon (keeps header crisp; event crest is showcased in Hero Card below) -->
    <header class="shrink-0 px-4 py-3 bg-[#0D1324]/92 backdrop-blur-md border-b border-[#253352]/80 flex items-center justify-between gap-2">
      <div class="flex items-center gap-2.5 min-w-0">
        <img
          :src="withBase('/shared/assets/icons/icon-192.png')"
          alt="乐聚互动 · LeParty"
          width="34"
          height="34"
          class="w-8.5 h-8.5 shrink-0 object-contain drop-shadow-[0_0_10px_rgba(240,78,122,0.35)]"
        />
        <div class="min-w-0">
          <h1 class="text-base sm:text-lg font-black text-[#F3F5FB] truncate leading-tight">{{ headerTitle }}</h1>
          <div class="text-[11px] text-[#98A6C2] truncate" translate="no">乐聚互动 · LeParty</div>
        </div>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <button
          v-if="pageMode === 'register'"
          type="button"
          @click="openEditMode()"
          class="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#18223B] hover:bg-[#1F2C4D] border border-[#2C3E66] text-xs sm:text-sm text-[#FBBF54] font-bold whitespace-nowrap active:scale-95 transition-[background-color,transform]"
        >
          修改资料
        </button>
        <button
          v-else
          type="button"
          @click="pageMode = 'register'"
          class="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#18223B] hover:bg-[#1F2C4D] border border-[#2C3E66] text-xs sm:text-sm text-[#38D9F5] font-bold whitespace-nowrap active:scale-95 transition-[background-color,transform]"
        >
          返回报名
        </button>
        <a
          v-if="sessionId && !registrationOnly && pageMode === 'register'"
          :href="withBase(`/play/?session=${sessionId}`)"
          class="min-h-[40px] inline-flex items-center px-2 text-xs sm:text-sm text-[#38D9F5] hover:underline font-bold whitespace-nowrap"
        >
          登录
        </a>
      </div>
    </header>

    <!-- ==================== MODE A: NEW REGISTRATION ==================== -->
    <template v-if="pageMode === 'register'">
      <main
        class="flex-1 overflow-y-auto px-5 py-5"
        @touchstart.passive="onStepTouchStart"
        @touchend.passive="onStepTouchEnd"
      >
        <!-- Success View -->
        <div v-if="submitted" class="py-8 text-center space-y-5">
          <div class="relative mx-auto w-44 h-44 flex items-center justify-center">
            <div class="absolute inset-0 rounded-full bg-[#E5C57A]/15 blur-2xl pointer-events-none"></div>
            <picture class="relative block w-44 h-44">
              <source
                v-if="String(eventLogo.lg || eventLogo.md || '').endsWith('.webp')"
                :srcset="withBase(eventLogo.lg || eventLogo.md)"
                type="image/webp"
              />
              <img
                :src="withBase(eventLogo.fallbackPng || eventLogo.lg || eventLogo.md)"
                alt="活动标志"
                width="176"
                height="176"
                class="w-44 h-44 object-contain drop-shadow-[0_8px_28px_rgba(229,197,122,0.3)]"
              />
            </picture>
          </div>
          <div class="space-y-2">
            <h2 class="text-2xl font-black text-[#F3F5FB]">报名已提交</h2>
            <p class="text-sm text-[#98A6C2] leading-relaxed max-w-xs mx-auto">
              账号 <span class="text-[#FBBF54] font-bold">{{ form.username }}</span>（{{ form.name }}）已保存。活动现场可用手机号或用户名直接登录。
            </p>
          </div>
          <div class="pt-2 flex flex-col gap-3">
            <a
              v-if="!registrationOnly"
              :href="withBase(sessionId ? `/play/?session=${sessionId}` : '/play/')"
              class="w-full min-h-[52px] inline-flex items-center justify-center rounded-xl lp-btn-primary font-black text-base"
            >
              前往观众端登录
            </a>
            <div v-else class="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-400/35 text-emerald-200 text-sm leading-relaxed">
              预报名信息已保存！活动现场扫码后，用刚才设置的手机号或用户名与密码登录即可参与互动。
            </div>
            <button
              type="button"
              @click="openEditMode(form.username)"
              class="w-full min-h-[48px] py-3 rounded-xl bg-[#11182B] hover:bg-[#18223B] border border-[#253352] text-[#FBBF54] text-sm font-bold active:scale-[0.98]"
            >
              修改刚才提交的资料
            </button>
            <button
              type="button"
              @click="resetForm"
              class="w-full min-h-[48px] py-3 rounded-xl bg-[#11182B] hover:bg-[#18223B] border border-[#253352] text-[#C7D2E7] text-sm font-bold active:scale-[0.98]"
            >
              帮另一位同学或同事报名
            </button>
          </div>
        </div>

        <!-- STEP 1-3 kept mounted via v-show so photos & crop state never vanish on Back/Next -->
        <template v-else>
          <!-- STEP 1: Ceremonial Event Crest Hero Card -> Phone -> Username -> Password x2 -> Security Question -->
          <div v-show="step === 1" class="space-y-4">
            <div
              class="relative overflow-hidden rounded-3xl px-5 py-6 text-center border shadow-xl"
              :class="eventLogo.isDefault
                ? 'bg-gradient-to-b from-[#17213B] to-[#11182B] border-[#253352]'
                : 'bg-gradient-to-b from-[#2B0E18] via-[#1B1022] to-[#11182B] border-[#E5C57A]/35'"
            >
              <!-- Subtle radial spotlight behind crest -->
              <div
                class="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 w-56 h-56 rounded-full blur-3xl opacity-35"
                :style="{ background: eventLogo.isDefault ? 'radial-gradient(circle, #F04E7A 0%, transparent 70%)' : 'radial-gradient(circle, #E5C57A 0%, transparent 70%)' }"
              ></div>

              <div class="relative flex flex-col items-center space-y-3">
                <picture class="block">
                  <source
                    v-if="String(eventLogo.lg || eventLogo.md || '').endsWith('.webp')"
                    :srcset="withBase(eventLogo.lg || eventLogo.md)"
                    type="image/webp"
                  />
                  <img
                    :src="withBase(eventLogo.fallbackPng || eventLogo.lg || eventLogo.md)"
                    :alt="sessionName || '活动标志'"
                    width="192"
                    height="192"
                    class="object-contain transition-transform"
                    :class="eventLogo.isDefault
                      ? 'w-24 h-24 drop-shadow-[0_6px_20px_rgba(240,78,122,0.4)]'
                      : 'w-44 h-44 sm:w-48 sm:h-48 drop-shadow-[0_12px_32px_rgba(0,0,0,0.58)]'"
                  />
                </picture>

                <div class="space-y-1">
                  <div
                    v-if="sessionName && sessionName !== '乐聚互动 · LeParty'"
                    class="text-lg sm:text-xl font-black tracking-wide text-[#FAF6EC]"
                  >
                    {{ sessionName }}
                  </div>
                  <div class="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-[#E5C57A]/90">
                    <span class="w-6 h-px bg-[#E5C57A]/40"></span>
                    <span>活动预报名登记</span>
                    <span class="w-6 h-px bg-[#E5C57A]/40"></span>
                  </div>
                </div>
              </div>
            </div>

            <div class="p-3.5 rounded-2xl bg-[#11182B]/90 border border-[#38D9F5]/25 text-[#C7D2E7] text-xs sm:text-sm leading-relaxed">
              设置一个好记的临时密码即可（请勿使用银行或常用重要密码，现场仅用于登录和换手机找回积分，不发短信验证码）。
            </div>

            <div class="bg-[#11182B] border border-[#253352] rounded-2xl p-4 space-y-4">
              <div>
                <label for="reg-phone" class="text-[#E2E8F5] block mb-1.5 text-sm font-semibold">
                  手机号（11 位中国大陆手机号）*
                </label>
                <input
                  id="reg-phone"
                  name="tel"
                  v-model="form.phone"
                  type="tel"
                  inputmode="numeric"
                  autocomplete="tel"
                  maxlength="11"
                  placeholder="例如：13800138000…"
                  @input="onPhoneInput"
                  @blur="syncUsernameFromPhone"
                  class="lp-input w-full border rounded-xl px-4 py-3.5 text-base"
                  :class="phoneError ? '!border-rose-500' : ''"
                />
                <div aria-live="polite">
                  <div v-if="phoneError" class="text-xs text-rose-400 mt-1.5 font-semibold">{{ phoneError }}</div>
                </div>
              </div>

              <div>
                <label for="reg-username" class="text-[#E2E8F5] block mb-1.5 text-sm font-semibold">
                  用户名（默认同步手机号，可自由修改）*
                </label>
                <input
                  id="reg-username"
                  name="username"
                  v-model="form.username"
                  autocomplete="username"
                  spellcheck="false"
                  placeholder="填完手机号后自动同步，也可自定义…"
                  @input="onUsernameInput"
                  @blur="checkUsernameAvailability({ immediate: true })"
                  class="lp-input w-full border rounded-xl px-4 py-3.5 text-base"
                  :class="
                    usernameStatus.state === 'error'
                      ? '!border-rose-500'
                      : usernameStatus.state === 'ok'
                      ? '!border-emerald-400/70'
                      : ''
                  "
                />
                <div aria-live="polite">
                  <div v-if="usernameStatus.state === 'checking'" class="text-xs text-[#98A6C2] mt-1.5">
                    正在检查用户名是否可用…
                  </div>
                  <div v-else-if="usernameStatus.state === 'ok'" class="text-xs text-emerald-400 mt-1.5 font-semibold">
                    ✓ {{ usernameStatus.message }}
                  </div>
                  <div v-else-if="usernameStatus.state === 'error'" class="text-xs text-rose-400 mt-1.5 font-semibold">
                    ⚠️ {{ usernameStatus.message }}
                  </div>
                </div>
              </div>

              <div>
                <label for="reg-password" class="text-[#E2E8F5] block mb-1.5 text-sm font-semibold">
                  临时密码（至少 4 位）*
                </label>
                <input
                  id="reg-password"
                  name="new-password"
                  v-model="form.password"
                  type="password"
                  autocomplete="new-password"
                  placeholder="设置简单好记的密码…"
                  class="lp-input w-full border rounded-xl px-4 py-3.5 text-base"
                />
              </div>

              <div>
                <label for="reg-confirm-password" class="text-[#E2E8F5] block mb-1.5 text-sm font-semibold">
                  确认密码（再输入一遍防止输错）*
                </label>
                <input
                  id="reg-confirm-password"
                  name="confirm-password"
                  v-model="form.confirmPassword"
                  type="password"
                  autocomplete="new-password"
                  placeholder="请再次输入刚才设置的密码…"
                  class="lp-input w-full border rounded-xl px-4 py-3.5 text-base"
                  :class="
                    passwordMismatch
                      ? '!border-rose-500'
                      : passwordMatched
                      ? '!border-emerald-400/70'
                      : ''
                  "
                />
                <div aria-live="polite">
                  <div v-if="passwordMismatch" class="text-xs text-rose-400 mt-1.5 font-semibold">
                    ⚠️ 两次输入的密码不一致
                  </div>
                  <div v-else-if="passwordMatched" class="text-xs text-emerald-400 mt-1.5 font-semibold">
                    ✓ 两次密码一致
                  </div>
                </div>
              </div>
            </div>

            <div class="bg-[#11182B] border border-[#253352] rounded-2xl p-4 space-y-4">
              <div>
                <label for="reg-sec-q" class="text-[#E2E8F5] block mb-1.5 text-sm font-semibold">
                  安全问题（忘密码时自助找回）*
                </label>
                <select
                  id="reg-sec-q"
                  name="securityQuestion"
                  v-model="form.securityQuestion"
                  class="lp-input w-full border rounded-xl px-4 py-3.5 text-base"
                >
                  <option v-for="q in PRESET_SECURITY_QUESTIONS" :key="q" :value="q">{{ q }}</option>
                </select>
              </div>

              <div>
                <label for="reg-sec-a" class="text-[#E2E8F5] block mb-1.5 text-sm font-semibold">
                  安全问题答案*
                </label>
                <input
                  id="reg-sec-a"
                  name="securityAnswer"
                  v-model="form.securityAnswer"
                  autocomplete="off"
                  placeholder="输入你的答案（记住它即可自助找回密码）…"
                  class="lp-input w-full border rounded-xl px-4 py-3.5 text-base"
                />
              </div>
            </div>
          </div>

          <!-- STEP 2: Real Info (Class/Dorm/Dept FIRST -> Real Name -> Unique Student/Employee ID) -->
          <div v-show="step === 2" class="space-y-4">
            <div class="p-3.5 rounded-2xl bg-[#11182B]/90 border border-[#FBBF54]/30 text-[#FDE68A] text-xs sm:text-sm leading-relaxed">
              请填写真实信息，方便老同学或同事在现场认出你，抽奖中奖后主持人也将据此核对发奖。
            </div>

            <div class="bg-[#11182B] border border-[#253352] rounded-2xl p-4 space-y-4">
              <div>
                <label for="reg-note" class="text-[#E2E8F5] block mb-1.5 text-sm font-semibold">
                  班级 / 宿舍 / 部门（选填）
                </label>
                <input
                  id="reg-note"
                  name="organization"
                  v-model="form.note"
                  autocomplete="organization"
                  placeholder="例如：高三2班 / 4栋302 / 研发部…"
                  class="lp-input w-full border rounded-xl px-4 py-3.5 text-base"
                />
              </div>

              <div>
                <label for="reg-name" class="text-[#E2E8F5] block mb-1.5 text-sm font-semibold">
                  真实姓名*
                </label>
                <input
                  id="reg-name"
                  name="name"
                  v-model="form.name"
                  autocomplete="name"
                  placeholder="例如：林晓…"
                  class="lp-input w-full border rounded-xl px-4 py-3.5 text-base"
                />
              </div>

              <div>
                <label for="reg-empno" class="text-[#E2E8F5] block mb-1.5 text-sm font-semibold">
                  学号 / 工号（选填，填写时需唯一用于区分重名）
                </label>
                <input
                  id="reg-empno"
                  name="employeeNo"
                  v-model="form.employeeNo"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="例如：学号 101 或 工号 E001…"
                  @input="onEmpNoInput"
                  @blur="checkEmpNoAvailability({ immediate: true })"
                  class="lp-input w-full border rounded-xl px-4 py-3.5 text-base"
                  :class="
                    empNoStatus.state === 'error'
                      ? '!border-rose-500'
                      : empNoStatus.state === 'ok'
                      ? '!border-emerald-400/70'
                      : ''
                  "
                />
                <div aria-live="polite">
                  <div v-if="empNoStatus.state === 'checking'" class="text-xs text-[#98A6C2] mt-1.5">
                    正在检查学号 / 工号唯一性…
                  </div>
                  <div v-else-if="empNoStatus.state === 'ok'" class="text-xs text-emerald-400 mt-1.5 font-semibold">
                    ✓ {{ empNoStatus.message }}
                  </div>
                  <div v-else-if="empNoStatus.state === 'error'" class="text-xs text-rose-400 mt-1.5 font-semibold">
                    ⚠️ {{ empNoStatus.message }}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- STEP 3: Photo 1 (Required recent) + Photo 2 (Optional old, cannot duplicate Photo 1) -->
          <div v-show="step === 3" class="space-y-4">
            <PhotoCropper
              ref="photo1Ref"
              label="照片1"
              hint="请上传近期照片（必填），上传后可单指拖动、双指捏合缩放调整构图。"
              placeholder="点击此处上传近期照片"
              :min-size="512"
              :output-size="512"
              required
              :forbid-signature="photo2Sig"
              @cropped="(url) => (form.photoNowDataUrl = url)"
              @signature="(sig) => (photo1Sig = sig)"
            />
            <PhotoCropper
              ref="photo2Ref"
              label="照片2"
              hint="请上传当年老照片，不能与照片1相同（选填；如果不填写，某些互动游戏可能无法参与）。"
              placeholder="点击此处上传当年老照片（选填）"
              :min-size="512"
              :output-size="512"
              :required="false"
              :forbid-signature="photo1Sig"
              @cropped="(url) => (form.photoOldDataUrl = url)"
              @signature="(sig) => (photo2Sig = sig)"
            />
          </div>
        </template>
      </main>

      <!-- Bottom Fixed Navigation (52px primary touch target + iOS safe area) -->
      <footer v-if="!submitted" class="shrink-0 px-4 pt-3.5 safe-bottom bg-[#0D1324]/95 backdrop-blur-md border-t border-[#253352]/80 flex gap-3">
        <button
          type="button"
          @click="step--"
          :disabled="step === 1"
          class="min-h-[52px] px-5 py-3 rounded-xl bg-[#18223B] hover:bg-[#1F2C4D] border border-[#2C3E66] disabled:opacity-35 text-[#E2E8F5] font-bold text-base whitespace-nowrap active:scale-[0.98]"
        >
          上一步
        </button>
        <button
          type="button"
          @click="onNextOrSubmit"
          :disabled="submitting || validatingStep"
          class="min-h-[52px] flex-1 py-3 rounded-xl lp-btn-primary disabled:opacity-50 font-black text-base whitespace-nowrap"
        >
          {{ step < 3 ? (validatingStep ? "校验中…" : "下一步") : submitting ? "提交中…" : "提交报名" }}
        </button>
      </footer>
    </template>

    <!-- ==================== MODE B: SELF-SERVICE PROFILE EDIT ==================== -->
    <template v-else>
      <main class="flex-1 overflow-y-auto px-5 py-5 space-y-4">
        <!-- B1. Verify Identity Gate -->
        <template v-if="!editProfile.token">
          <!-- Forgot Password Panel inside Registration Page -->
          <div v-if="showForgot" class="bg-[#11182B] border border-[#253352] rounded-2xl p-5 space-y-4">
            <div class="flex items-center justify-between">
              <h2 class="text-base font-black text-[#F3F5FB]">自助找回密码</h2>
              <button type="button" @click="showForgot = false" class="min-h-[40px] px-2 text-sm text-[#38D9F5] font-semibold">
                返回验证
              </button>
            </div>
            <div class="flex gap-2">
              <input
                v-model="forgotForm.username"
                aria-label="用户名或手机号"
                spellcheck="false"
                placeholder="输入报名时的用户名或手机号…"
                class="lp-input flex-1 border rounded-xl px-4 py-3 text-base"
              />
              <button
                type="button"
                @click="lookupForgotQuestion"
                class="min-h-[48px] px-4 rounded-xl bg-[#18223B] hover:bg-[#1F2C4D] border border-[#2C3E66] text-sm font-bold text-[#F3F5FB] whitespace-nowrap active:scale-[0.98]"
              >
                查安全问题
              </button>
            </div>
            <template v-if="forgotForm.question">
              <div class="p-3.5 rounded-xl bg-[#38D9F5]/10 border border-[#38D9F5]/30 space-y-1">
                <div class="text-xs text-[#38D9F5] font-semibold">你报名时设置的安全问题：</div>
                <div class="text-base font-bold text-[#F3F5FB]">{{ forgotForm.question }}</div>
              </div>
              <input
                v-model="forgotForm.answer"
                aria-label="安全问题答案"
                autocomplete="off"
                placeholder="输入安全问题答案…"
                class="lp-input w-full border rounded-xl px-4 py-3 text-base"
              />
              <input
                v-model="forgotForm.newPassword"
                type="password"
                aria-label="设置新密码"
                autocomplete="new-password"
                placeholder="设置新密码（至少 4 位）…"
                class="lp-input w-full border rounded-xl px-4 py-3 text-base"
              />
              <input
                v-model="forgotForm.confirmNewPassword"
                type="password"
                aria-label="确认新密码"
                autocomplete="new-password"
                placeholder="再次输入新密码确认…"
                class="lp-input w-full border rounded-xl px-4 py-3 text-base"
                :class="
                  forgotForm.confirmNewPassword && forgotForm.newPassword !== forgotForm.confirmNewPassword
                    ? '!border-rose-500'
                    : ''
                "
              />
              <button
                type="button"
                @click="submitForgotReset"
                :disabled="forgotLoading"
                class="w-full min-h-[52px] py-3.5 rounded-xl lp-btn-primary disabled:opacity-50 font-black text-base"
              >
                {{ forgotLoading ? "重置中…" : "确认重置密码" }}
              </button>
            </template>
          </div>

          <!-- Login to Edit Profile -->
          <div v-else class="bg-[#11182B] border border-[#253352] rounded-2xl p-5 space-y-4">
            <div class="p-3.5 rounded-xl bg-[#38D9F5]/10 border border-[#38D9F5]/25 text-[#C7D2E7] text-xs sm:text-sm leading-relaxed">
              输入报名时的用户名（或手机号）和密码验证身份，即可修改姓名、班级/部门、学号/工号、照片或密码。
            </div>
            <div>
              <label for="edit-auth-user" class="text-[#E2E8F5] block mb-1.5 text-sm font-semibold">用户名 / 手机号</label>
              <input
                id="edit-auth-user"
                name="username"
                v-model="editAuth.username"
                autocomplete="username"
                spellcheck="false"
                placeholder="报名时的手机号或用户名…"
                class="lp-input w-full border rounded-xl px-4 py-3.5 text-base"
              />
            </div>
            <div>
              <label for="edit-auth-pass" class="text-[#E2E8F5] block mb-1.5 text-sm font-semibold">密码</label>
              <input
                id="edit-auth-pass"
                name="current-password"
                v-model="editAuth.password"
                type="password"
                autocomplete="current-password"
                placeholder="输入报名时设置的密码…"
                @keyup.enter="verifyProfileLogin"
                class="lp-input w-full border rounded-xl px-4 py-3.5 text-base"
              />
            </div>
            <button
              type="button"
              @click="verifyProfileLogin"
              :disabled="editAuth.loading"
              class="w-full min-h-[52px] py-3.5 rounded-xl lp-btn-primary disabled:opacity-50 font-black text-base"
            >
              {{ editAuth.loading ? "验证中…" : "验证并加载我的资料" }}
            </button>
            <div class="flex items-center justify-end">
              <button type="button" @click="openForgotFromEdit" class="min-h-[40px] px-2 text-sm text-[#FBBF54] hover:underline font-semibold">
                忘记密码？通过安全问题重置
              </button>
            </div>
          </div>
        </template>

        <!-- B2. Unified Shared ProfileEditor Component (16px Mobile-First) -->
        <template v-else>
          <ProfileEditor
            v-if="editProfile.token && editProfile.registrant"
            :profile-token="editProfile.token"
            :registrant="editProfile.registrant"
            @saved="onEditProfileSaved"
            @expired="logoutEditProfile"
          />
          <button
            type="button"
            @click="logoutEditProfile"
            class="w-full min-h-[48px] py-3 rounded-xl bg-[#11182B] hover:bg-[#18223B] border border-[#253352] text-[#98A6C2] text-sm font-bold active:scale-[0.98]"
          >
            退出修改
          </button>
        </template>
      </main>
    </template>

    <AttributionFooter class="shrink-0 px-4 py-2" />

    <!-- Optional Photo 2 Warning Confirmation Modal -->
    <ConfirmModal
      :open="showPhoto2Modal"
      title="未上传照片2，确认直接提交？"
      description="照片2（当年老照片）可以不填，但如果不上传的话，现场的「新旧照片连连看」「怀旧照片对比」等部分互动游戏可能无法参与。确定跳过照片2直接提交报名吗？"
      confirm-label="仍要提交"
      @cancel="showPhoto2Modal = false"
      @confirm="confirmSubmitWithoutPhoto2"
    />

    <ToastContainer />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import { apiFetch, resolveSessionId } from "@shared/socket.js";
import { showToast } from "@shared/toast.js";
import ToastContainer from "@shared/components/ToastContainer.vue";
import AttributionFooter from "@shared/components/AttributionFooter.vue";
import ConfirmModal from "@shared/components/ConfirmModal.vue";
import PhotoCropper from "@shared/components/PhotoCropper.vue";
import ProfileEditor from "@shared/components/ProfileEditor.vue";
import { withBase } from "@shared/basePath.js";

const PRESET_SECURITY_QUESTIONS = [
  "我们班主任（或直属领导）姓什么？",
  "你当年在几班（或目前在哪个部门）？",
  "当年同桌（或关系最好的同事）叫什么名字？",
  "你当年住在哪栋宿舍（或工位在几楼）？",
  "学校或公司附近你最常去的小吃店/饭馆是？",
  "你的家乡在哪个城市？",
  "大家最常叫你的绰号或称呼是什么？",
  "你最喜欢的一道家乡菜是什么？",
  "你最难忘的一次旅行目的地是？",
  "你最喜欢的歌手或乐队是谁？",
  "你最喜欢的运动或业余爱好是什么？",
  "你最喜欢的聚会/团建活动是什么？",
  "你最喜欢的一部电影或电视剧是？",
  "你养过（或最想养）的宠物是什么？",
];

const CHINA_PHONE_RE = /^1[3-9]\d{9}$/;

const sessionId = ref(null);
const sessionName = ref("乐聚互动 · LeParty");
const eventLogo = ref({
  sm: "/shared/assets/icons/icon-192.png",
  md: "/shared/assets/icons/icon-192.png",
  lg: "/shared/assets/icons/icon-512.png",
  isDefault: true,
});
const registrationOnly = ref(false);
const pageMode = ref("register"); // register | edit

// ---------- Register Flow State ----------
const step = ref(1);
const submitting = ref(false);
const submitted = ref(false);
const validatingStep = ref(false);
const phoneError = ref("");
const usernameStatus = reactive({ state: "idle", message: "" });
const empNoStatus = reactive({ state: "idle", message: "" });
let usernameTimer = null;
let usernameCheckSeq = 0;
let empNoTimer = null;
let empNoCheckSeq = 0;
const photo1Sig = ref("");
const photo2Sig = ref("");
const showPhoto2Modal = ref(false);

const photo1Ref = ref(null);
const photo2Ref = ref(null);

const form = reactive({
  phone: "",
  username: "",
  password: "",
  confirmPassword: "",
  securityQuestion: PRESET_SECURITY_QUESTIONS[0],
  securityAnswer: "",
  note: "",
  name: "",
  employeeNo: "",
  photoNowDataUrl: "",
  photoOldDataUrl: "",
});

const passwordMismatch = computed(
  () => form.confirmPassword.length > 0 && form.password !== form.confirmPassword
);
const passwordMatched = computed(
  () => form.password.length >= 4 && form.confirmPassword.length > 0 && form.password === form.confirmPassword
);

// ---------- Self-Service Profile Edit State ----------
const editAuth = reactive({ username: "", password: "", loading: false });
const editProfile = reactive({ token: "", registrant: null });

// Forgot Password inside Edit Gate
const showForgot = ref(false);
const forgotLoading = ref(false);
const forgotForm = reactive({ username: "", question: "", answer: "", newPassword: "", confirmNewPassword: "" });

const headerTitle = computed(() => {
  if (pageMode.value === "edit") return "修改已报名资料";
  if (submitted.value) return "活动报名";
  if (step.value === 1) return "活动报名 · 账号信息";
  if (step.value === 2) return "活动报名 · 真实信息";
  return "活动报名 · 上传照片";
});

// ---------- Register Validation Helpers ----------
function onPhoneInput() {
  form.phone = form.phone.replace(/\D/g, "").slice(0, 11);
  if (form.phone.length === 11) {
    if (CHINA_PHONE_RE.test(form.phone)) {
      phoneError.value = "";
      syncUsernameFromPhone();
    } else {
      phoneError.value = "手机号格式不正确（需为 1 开头的 11 位中国大陆手机号）";
    }
  } else {
    phoneError.value = "";
  }
}

function syncUsernameFromPhone() {
  const clean = form.phone.trim();
  if (CHINA_PHONE_RE.test(clean) && !form.username.trim()) {
    form.username = clean;
    checkUsernameAvailability({ immediate: true });
  }
}

function onUsernameInput() {
  if (usernameTimer) clearTimeout(usernameTimer);
  const clean = form.username.trim();
  if (!clean) {
    usernameStatus.state = "idle";
    usernameStatus.message = "";
    return;
  }
  if (/\s/.test(clean)) {
    usernameStatus.state = "error";
    usernameStatus.message = "用户名不能包含空格";
    return;
  }
  if (clean.length < 2) {
    usernameStatus.state = "error";
    usernameStatus.message = "用户名至少需要 2 个字符";
    return;
  }
  if (clean.length > 32) {
    usernameStatus.state = "error";
    usernameStatus.message = "用户名不能超过 32 个字符";
    return;
  }
  usernameStatus.state = "checking";
  usernameStatus.message = "";
  usernameTimer = setTimeout(() => checkUsernameAvailability({ immediate: true }), 350);
}

async function checkUsernameAvailability({ immediate = false } = {}) {
  if (usernameTimer) clearTimeout(usernameTimer);
  const clean = form.username.trim();
  if (immediate && form.username !== clean) form.username = clean;
  if (!clean) {
    usernameStatus.state = immediate ? "error" : "idle";
    usernameStatus.message = immediate ? "请填写用户名" : "";
    return false;
  }
  if (/\s/.test(clean)) {
    usernameStatus.state = "error";
    usernameStatus.message = "用户名不能包含空格";
    return false;
  }
  if (clean.length < 2) {
    usernameStatus.state = "error";
    usernameStatus.message = "用户名至少需要 2 个字符";
    return false;
  }
  if (clean.length > 32) {
    usernameStatus.state = "error";
    usernameStatus.message = "用户名不能超过 32 个字符";
    return false;
  }

  const seq = ++usernameCheckSeq;
  usernameStatus.state = "checking";
  usernameStatus.message = "";
  try {
    const res = await apiFetch(`/api/registrations/check-username?username=${encodeURIComponent(clean)}`);
    if (seq !== usernameCheckSeq) return false;
    if (res.available) {
      usernameStatus.state = "ok";
      usernameStatus.message = res.message || "该用户名可以使用";
      return true;
    }
    usernameStatus.state = "error";
    usernameStatus.message = res.message || "该用户名已被注册，请换一个";
    return false;
  } catch (e) {
    if (seq !== usernameCheckSeq) return false;
    usernameStatus.state = "error";
    usernameStatus.message = e.message || "无法校验用户名，请稍后重试";
    return false;
  }
}

function onEmpNoInput() {
  if (empNoTimer) clearTimeout(empNoTimer);
  const clean = form.employeeNo.trim();
  if (!clean) {
    empNoStatus.state = "idle";
    empNoStatus.message = "";
    return;
  }
  if (/\s/.test(clean)) {
    empNoStatus.state = "error";
    empNoStatus.message = "学号 / 工号不能包含空格";
    return;
  }
  if (clean.length > 32) {
    empNoStatus.state = "error";
    empNoStatus.message = "学号 / 工号不能超过 32 个字符";
    return;
  }
  empNoStatus.state = "checking";
  empNoStatus.message = "";
  empNoTimer = setTimeout(() => checkEmpNoAvailability({ immediate: true }), 350);
}

async function checkEmpNoAvailability({ immediate = false } = {}) {
  if (empNoTimer) clearTimeout(empNoTimer);
  const clean = form.employeeNo.trim();
  if (immediate && form.employeeNo !== clean) form.employeeNo = clean;
  if (!clean) {
    empNoStatus.state = "idle";
    empNoStatus.message = "";
    return true;
  }
  if (/\s/.test(clean)) {
    empNoStatus.state = "error";
    empNoStatus.message = "学号 / 工号不能包含空格";
    return false;
  }
  if (clean.length > 32) {
    empNoStatus.state = "error";
    empNoStatus.message = "学号 / 工号不能超过 32 个字符";
    return false;
  }
  const seq = ++empNoCheckSeq;
  empNoStatus.state = "checking";
  empNoStatus.message = "";
  try {
    const res = await apiFetch(`/api/registrations/check-employee-no?employeeNo=${encodeURIComponent(clean)}`);
    if (seq !== empNoCheckSeq) return false;
    if (res.available) {
      empNoStatus.state = "ok";
      empNoStatus.message = res.message || "该学号 / 工号可以使用";
      return true;
    }
    empNoStatus.state = "error";
    empNoStatus.message = res.message || "该学号 / 工号已被他人使用，请核对后再填";
    return false;
  } catch (e) {
    if (seq !== empNoCheckSeq) return false;
    empNoStatus.state = "error";
    empNoStatus.message = e.message || "无法校验学号 / 工号";
    return false;
  }
}

async function validateStep(s) {
  if (s === 1) {
    const cleanPhone = form.phone.trim();
    if (!CHINA_PHONE_RE.test(cleanPhone)) {
      phoneError.value = "请输入有效的 11 位中国大陆手机号（如 138xxxxxxxx）";
      showToast(phoneError.value, "warn");
      return false;
    }
    phoneError.value = "";
    if (!form.username.trim()) {
      form.username = cleanPhone;
    }
    validatingStep.value = true;
    const usernameOk = await checkUsernameAvailability({ immediate: true });
    validatingStep.value = false;
    if (!usernameOk) {
      showToast(usernameStatus.message || "请修改用户名后再继续", "warn");
      return false;
    }
    if (form.password.length < 4) {
      showToast("请设置至少 4 位的临时密码", "warn");
      return false;
    }
    if (form.password !== form.confirmPassword) {
      showToast("两次输入的密码不一致，请重新核对", "warn");
      return false;
    }
    if (!form.securityQuestion || !form.securityAnswer.trim()) {
      showToast("请选择安全问题并填写答案", "warn");
      return false;
    }
  }
  if (s === 2) {
    if (!form.name.trim()) {
      showToast("请填写真实姓名", "warn");
      return false;
    }
    if (form.employeeNo.trim()) {
      validatingStep.value = true;
      const empOk = await checkEmpNoAvailability({ immediate: true });
      validatingStep.value = false;
      if (!empOk) {
        showToast(empNoStatus.message || "学号 / 工号重复，请核对", "warn");
        return false;
      }
    }
  }
  if (s === 3) {
    if (photo1Ref.value?.hasUnconfirmedImage()) {
      showToast("请先点击「确认使用」完成照片1的构图调整", "warn");
      return false;
    }
    if (!form.photoNowDataUrl) {
      showToast("请先上传照片1（近期照片）并确认使用", "warn");
      return false;
    }
    if (photo2Ref.value?.hasUnconfirmedImage()) {
      showToast("照片2 尚未确认，请点击「确认使用」或「移除」", "warn");
      return false;
    }
    if (form.photoOldDataUrl && form.photoOldDataUrl === form.photoNowDataUrl) {
      showToast("照片2 不能与照片1 相同，请更换一张不同的照片", "error");
      return false;
    }
  }
  return true;
}

async function performSubmit() {
  submitting.value = true;
  try {
    await apiFetch("/api/registrations", {
      method: "POST",
      body: JSON.stringify({
        phone: form.phone.trim(),
        username: form.username.trim(),
        password: form.password,
        securityQuestion: form.securityQuestion,
        securityAnswer: form.securityAnswer.trim(),
        note: form.note.trim(),
        name: form.name.trim(),
        employeeNo: form.employeeNo.trim(),
        photoNowDataUrl: form.photoNowDataUrl,
        photoOldDataUrl: form.photoOldDataUrl,
        source: "onsite",
      }),
    });
    submitted.value = true;
    showToast("报名已提交！", "success");
  } catch (e) {
    showToast(e.message, "error");
  } finally {
    submitting.value = false;
  }
}

async function onNextOrSubmit() {
  if (!(await validateStep(step.value))) return;
  if (step.value < 3) {
    step.value++;
    return;
  }
  if (!form.photoOldDataUrl) {
    showPhoto2Modal.value = true;
    return;
  }
  await performSubmit();
}

async function confirmSubmitWithoutPhoto2() {
  showPhoto2Modal.value = false;
  await performSubmit();
}

function resetForm() {
  submitted.value = false;
  step.value = 1;
  phoneError.value = "";
  usernameStatus.state = "idle";
  usernameStatus.message = "";
  empNoStatus.state = "idle";
  empNoStatus.message = "";
  photo1Sig.value = "";
  photo2Sig.value = "";
  form.phone = "";
  form.username = "";
  form.password = "";
  form.confirmPassword = "";
  form.securityQuestion = PRESET_SECURITY_QUESTIONS[0];
  form.securityAnswer = "";
  form.note = "";
  form.name = "";
  form.employeeNo = "";
  form.photoNowDataUrl = "";
  form.photoOldDataUrl = "";
  photo1Ref.value?.reset();
  photo2Ref.value?.reset();
}

// ---------- Self-Service Profile Edit Logic ----------
function openEditMode(prefillUsername = "") {
  pageMode.value = "edit";
  showForgot.value = false;
  if (prefillUsername && !editProfile.token) {
    editAuth.username = prefillUsername;
  }
}

function openForgotFromEdit() {
  forgotForm.username = editAuth.username || "";
  forgotForm.question = "";
  forgotForm.answer = "";
  forgotForm.newPassword = "";
  forgotForm.confirmNewPassword = "";
  showForgot.value = true;
}

async function lookupForgotQuestion() {
  const key = forgotForm.username.trim();
  if (!key) return showToast("请输入用户名或手机号", "warn");
  try {
    const res = await apiFetch(`/api/registrations/security-question?username=${encodeURIComponent(key)}`);
    forgotForm.question = res.securityQuestion;
  } catch (e) {
    showToast(e.message, "error");
  }
}

async function submitForgotReset() {
  if (!forgotForm.answer.trim()) return showToast("请输入安全问题答案", "warn");
  if (forgotForm.newPassword.length < 4) return showToast("新密码至少 4 位", "warn");
  if (forgotForm.newPassword !== forgotForm.confirmNewPassword) return showToast("两次输入的新密码不一致", "warn");
  forgotLoading.value = true;
  try {
    const res = await apiFetch("/api/registrations/reset-password", {
      method: "POST",
      body: JSON.stringify({
        username: forgotForm.username.trim(),
        securityAnswer: forgotForm.answer.trim(),
        newPassword: forgotForm.newPassword,
      }),
    });
    showToast(res.message || "密码已重置", "success");
    editAuth.username = forgotForm.username.trim();
    editAuth.password = forgotForm.newPassword;
    showForgot.value = false;
  } catch (e) {
    showToast(e.message, "error");
  } finally {
    forgotLoading.value = false;
  }
}

async function verifyProfileLogin() {
  if (!editAuth.username.trim() || !editAuth.password) {
    return showToast("请输入用户名/手机号和密码", "warn");
  }
  editAuth.loading = true;
  try {
    const res = await apiFetch("/api/registrations/profile/auth", {
      method: "POST",
      body: JSON.stringify({ username: editAuth.username.trim(), password: editAuth.password }),
    });
    editProfile.token = res.profileToken;
    editProfile.registrant = res.registrant;
    showToast("验证成功，可以开始修改资料", "success");
  } catch (e) {
    showToast(e.message, "error");
  } finally {
    editAuth.loading = false;
  }
}

function onEditProfileSaved({ profileToken, registrant }) {
  editProfile.token = profileToken;
  editProfile.registrant = registrant;
}

function logoutEditProfile() {
  editProfile.token = "";
  editProfile.registrant = null;
  editAuth.password = "";
}

// ---------- Swipe-Right Gesture to Go Back ----------
let stepTouchStartX = 0;
let stepTouchStartY = 0;
let stepTouchIgnored = false;

function onStepTouchStart(e) {
  const t = e.touches?.[0];
  if (!t) return;
  stepTouchIgnored = !!e.target?.closest?.("[data-gesture-ignore], input, select, textarea");
  stepTouchStartX = t.clientX;
  stepTouchStartY = t.clientY;
}

function onStepTouchEnd(e) {
  if (stepTouchIgnored || submitted.value) return;
  const t = e.changedTouches?.[0];
  if (!t) return;
  const dx = t.clientX - stepTouchStartX;
  const dy = t.clientY - stepTouchStartY;
  if (dx > 80 && Math.abs(dy) < 50 && step.value > 1) {
    step.value--;
  }
}

onMounted(async () => {
  try {
    const h = await apiFetch("/health");
    registrationOnly.value = !!h?.registrationOnly;
  } catch {
    // ignore
  }
  sessionId.value = await resolveSessionId();
  try {
    const q = sessionId.value ? `?session=${encodeURIComponent(sessionId.value)}` : "";
    const branding = await apiFetch(`/api/registrations/branding${q}`);
    if (branding?.event_logo) eventLogo.value = branding.event_logo;
    if (branding?.sessionName) sessionName.value = branding.sessionName;
  } catch {
    // fallback to default APP logo
  }
});
</script>
