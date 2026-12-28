<template>
  <div class="space-y-6 text-xs">
    <!-- 1. Prizes CRUD -->
    <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
      <h3 class="text-sm font-bold text-white">1. 奖品池（持久化存储）</h3>
      <div class="grid grid-cols-1 md:grid-cols-5 gap-2">
        <input v-model="prizeForm.name" placeholder="奖品名称（如：降噪耳机）" class="md:col-span-2 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        <select v-model="prizeForm.type" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
          <option value="physical">实物奖品</option>
          <option value="points">积分奖励</option>
        </select>
        <input v-if="prizeForm.type === 'points'" v-model.number="prizeForm.points_value" type="number" placeholder="奖励分值" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        <input v-else v-model.number="prizeForm.quantity" type="number" min="1" placeholder="名额数" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        <button @click="addPrize" class="py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold">+ 添加奖品</button>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        <div v-for="p in prizes" :key="p.id" class="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
          <div>
            <div class="font-bold text-amber-300">{{ p.name }}</div>
            <div class="text-slate-400">{{ p.type === "points" ? `积分奖励 +${p.points_value}分` : `实物 · ${p.quantity} 名额` }}</div>
          </div>
          <button @click="deletePrize(p.id)" class="text-rose-400 hover:text-rose-300 font-bold">删除</button>
        </div>
      </div>
    </div>

    <!-- 2. Lottery Rounds CRUD -->
    <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4">
      <h3 class="text-sm font-bold text-white">2. 抽奖轮次与规则设置（支持 0 分免费抽 · 每人份数上限 · 开抽前可撤回 · 同轮不连中）</h3>
      <div class="grid grid-cols-1 md:grid-cols-8 gap-2.5">
        <input v-model="roundForm.title" placeholder="轮次名称（如：二等奖抽取）" class="md:col-span-2 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        <select v-model="roundForm.spin_style" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
          <option value="wheel">大转盘（固定 1 名/次）</option>
          <option value="ball_machine">摇奖机（手动开闸，可配多名/次）</option>
          <option value="marble_race">弹珠赛跑（适合人多，可配多名/次）</option>
        </select>
        <input v-model.number="roundForm.target_winner_count" type="number" min="1" placeholder="总名额" title="本轮总中奖名额" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        <input v-model.number="roundForm.stake_unit_points" type="number" min="0" placeholder="每份分值(0免费)" title="每份所需押分，填 0 表示免费抽奖" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        <input v-model.number="roundForm.max_tickets_per_person" type="number" min="0" placeholder="每人限押(0不限)" title="每人最多可押几份，0 表示不限制" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        <input v-model.number="roundForm.max_total_tickets" type="number" min="0" placeholder="总上限(0不限)" title="本轮总份数/弹珠数上限，0 表示不限制" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        <button @click="addRound" class="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold">+ 新建轮次</button>
      </div>
      <div class="text-[11px] text-slate-400">
        💡 每份分值填 <span class="text-emerald-300 font-bold">0</span> 为全员免费抽奖（每人限 1 份）；填 <span class="text-amber-300 font-bold">>0</span>（如 10 或 100）则需扣分换票，可配合「每人限押份数」（如 3 份）防止高分垄断。
      </div>
      <div v-if="roundForm.spin_style !== 'wheel'" class="flex items-center gap-3">
        <label class="text-slate-400">单次抽出名额：</label>
        <input v-model.number="roundForm.quota_per_draw" type="number" min="1" max="10" class="w-20 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white" />
      </div>
      <div v-if="prizes.length" class="flex flex-wrap items-center gap-2">
        <span class="text-slate-400">绑定奖品（多个时按点选顺序对应第 1、2、3…个开出的人）：</span>
        <button
          v-for="p in prizes"
          :key="p.id"
          type="button"
          @click="toggleRoundPrize(p.id)"
          class="px-2.5 py-1 rounded-full border font-semibold"
          :class="roundForm.prize_ids.includes(p.id) ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-slate-950 border-slate-700 text-slate-400'"
        >{{ roundForm.prize_ids.includes(p.id) ? `${roundForm.prize_ids.indexOf(p.id) + 1}. ` : "" }}{{ p.name }}</button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
        <div v-for="r in lotteryRounds" :key="r.id" class="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
          <div class="flex items-center justify-between">
            <span class="font-black text-sm text-amber-300">{{ r.title }}</span>
            <div class="flex gap-2">
              <button v-if="r.draws?.length" @click="undoLastDraw(r)" class="text-amber-300 hover:underline font-bold">撤回上一抽</button>
              <button @click="resetRound(r.id)" class="text-sky-400 hover:underline font-bold">重置中奖</button>
              <button @click="deleteRound(r.id)" class="text-rose-400 hover:underline font-bold">删除</button>
            </div>
          </div>
          <div class="text-slate-400">
            皮肤：{{ r.spin_style === "wheel" ? "大转盘 (1名/次)" : r.spin_style === "marble_race" ? `弹珠赛跑 (${r.quota_per_draw}名/次)` : `摇奖机数字球 (${r.quota_per_draw}名/次)` }}
            · 总名额：{{ r.target_winner_count }}（余 {{ r.remaining_quota }}）
          </div>
          <div class="text-slate-400">
            <template v-if="r.is_free || Number(r.stake_unit_points) === 0">
              <span class="text-emerald-300 font-bold">免费抽奖（0 分参与 · 每人限 1 份）</span>
            </template>
            <template v-else>
              押分规则：每 {{ r.stake_unit_points }} 分 = 1 份
              · {{ Number(r.max_tickets_per_person) > 0 ? `每人限押 ${r.max_tickets_per_person} 份` : "份数不限" }}
            </template>
            · {{ Number(r.max_total_tickets) > 0 ? `总上限 ${r.max_total_tickets} 份` : "总份数不限" }}
            · 已参与 {{ r.entries?.length || 0 }} 人 / {{ r.total_tickets }} 份
          </div>
          <div class="flex flex-wrap items-center gap-3 text-slate-400">
            <label v-if="!(r.is_free || Number(r.stake_unit_points) === 0)">每人限押
              <input type="number" min="0" :value="r.max_tickets_per_person" @change="saveRound(r, 'max_tickets_per_person', $event)" class="w-14 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-white" /> 份（0 不限）
            </label>
            <label>总上限
              <input type="number" min="0" :value="r.max_total_tickets || 0" @change="saveRound(r, 'max_total_tickets', $event)" class="w-16 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-white" /> 份（0 不限）
            </label>
            <label>总名额
              <input type="number" min="1" :value="r.target_winner_count" @change="saveRound(r, 'target_winner_count', $event)" class="w-14 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-white" />
            </label>
          </div>
          <div v-if="r.prizes?.length" class="text-slate-400">奖品顺序：{{ r.prizes.map((p) => p.name).join(" → ") }}</div>
          <div class="text-slate-500 font-mono text-[10px] break-all">下次开奖指纹：{{ r.next_hash }}</div>
          <div v-if="r.winners?.length" class="pt-1 border-t border-slate-800 text-emerald-300 font-bold">
            已中奖名单：{{ r.winners.map((w) => (w.prize ? `${w.nickname}（${w.prize}）` : w.nickname)).join("、") }}
            <button @click="verifyRound(r)" class="ml-2 px-2 py-0.5 rounded bg-sky-500/20 text-sky-300">验算</button>
          </div>
          <div v-if="legacy[r.id]" class="text-[10px] text-slate-500">另有 {{ legacy[r.id] }} 次是启用验算之前开的奖，没有指纹，无法验算。</div>
          <ul v-if="proofs[r.id]" class="space-y-1 text-[10px] font-mono text-slate-400 break-all">
            <li v-for="d in proofs[r.id]" :key="d.drawIndex">
              <span :class="d.ok ? 'text-emerald-300' : 'text-rose-400'">{{ d.ok ? "✓ 验算一致" : "✗ 验算不一致" }}</span>
              第 {{ d.drawIndex }} 次 · {{ d.names }}<br />种子 {{ d.seed }}<br />指纹 {{ d.commitHash }}
            </li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive } from "vue";
import { pickWinners, sha256Hex } from "@shared/lotteryDraw.js";
import { apiFetch } from "@shared/socket.js";
import { showToast } from "@shared/toast.js";

const props = defineProps({
  sessionId: { type: String, required: true },
  prizes: { type: Array, default: () => [] },
  lotteryRounds: { type: Array, default: () => [] },
});
const emit = defineEmits(["refresh"]);

const prizeForm = reactive({ name: "", type: "physical", points_value: 50, quantity: 3 });
const roundForm = reactive({
  title: "",
  spin_style: "ball_machine",
  quota_per_draw: 2,
  target_winner_count: 3,
  stake_unit_points: 5,
  max_tickets_per_person: 2,
  max_total_tickets: 0,
  prize_ids: [],
});

function toggleRoundPrize(id) {
  const idx = roundForm.prize_ids.indexOf(id);
  if (idx === -1) roundForm.prize_ids.push(id);
  else roundForm.prize_ids.splice(idx, 1);
}

async function addPrize() {
  if (!prizeForm.name.trim()) return showToast("请输入奖品名称", "warn");
  await apiFetch(`/api/sessions/${props.sessionId}/prizes`, { method: "POST", body: JSON.stringify(prizeForm) });
  prizeForm.name = "";
  showToast("奖品已添加", "success");
  emit("refresh");
}

async function deletePrize(id) {
  await apiFetch(`/api/sessions/${props.sessionId}/prizes/${id}`, { method: "DELETE" });
  emit("refresh");
}

async function addRound() {
  if (!roundForm.title.trim()) return showToast("请输入轮次名称", "warn");
  await apiFetch(`/api/sessions/${props.sessionId}/lottery-rounds`, {
    method: "POST",
    body: JSON.stringify({
      ...roundForm,
      min_stake_points: roundForm.stake_unit_points,
    }),
  });
  roundForm.title = "";
  roundForm.prize_ids = [];
  showToast("抽奖轮次已创建", "success");
  emit("refresh");
}

async function saveRound(r, field, event) {
  try {
    await apiFetch(`/api/sessions/${props.sessionId}/lottery-rounds/${r.id}`, {
      method: "PATCH",
      body: JSON.stringify({ [field]: Math.max(field === "target_winner_count" ? 1 : 0, Math.round(Number(event.target.value) || 0)) }),
    });
    showToast("已保存", "success");
    emit("refresh");
  } catch (err) {
    showToast(err.message, "error");
  }
}

const proofs = reactive({});
const legacy = reactive({});
/** 在本机浏览器里按公开的公式重算一遍，和记录的中奖者比对 */
async function verifyRound(r) {
  const res = await apiFetch(`/api/sessions/${props.sessionId}/lottery-rounds/${r.id}/verify`);
  legacy[r.id] = res.legacyCount;
  proofs[r.id] = res.draws.map((d) => {
    const again = pickWinners(d.seed, d.drawIndex, d.pool, d.winnerIds.length).map((w) => w.participant_id);
    return {
      ...d,
      ok: sha256Hex(d.seed) === d.commitHash && again.join() === d.winnerIds.join(),
      names: d.winnerIds.map((id) => d.pool.find((e) => e.participant_id === id)?.nickname).join("、"),
    };
  });
}

async function undoLastDraw(round) {
  if (!window.confirm(`确认撤回《${round.title}》的最近一次开奖吗？前面已确认的中奖记录会保留。`)) return;
  delete proofs[round.id];
  delete legacy[round.id];
  await apiFetch(`/api/sessions/${props.sessionId}/lottery-rounds/${round.id}/undo-last-draw`, { method: "POST" });
  showToast("已撤回上一抽，可重新开出本次名额", "warn");
  emit("refresh");
}

async function resetRound(id) {
  delete proofs[id];
  delete legacy[id];
  await apiFetch(`/api/sessions/${props.sessionId}/lottery-rounds/${id}/reset`, { method: "POST" });
  showToast("本轮抽奖记录已重置", "warn");
  emit("refresh");
}

async function deleteRound(id) {
  await apiFetch(`/api/sessions/${props.sessionId}/lottery-rounds/${id}`, { method: "DELETE" });
  emit("refresh");
}
</script>
