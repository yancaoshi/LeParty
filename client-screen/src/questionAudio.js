// 题目音频：只在大屏播放，由主持人控制；切到这道题就开始加载
import { onBeforeUnmount, reactive, watch } from "vue";
import { withBase } from "@shared/basePath.js";

/**
 * @param stage  当前题目（没有音频或不在答题画面时返回 null）
 * @param muted  大屏静音开关
 * @param report (stageId, state) 状态变化时回报给主持人
 */
export function useQuestionAudio(stage, muted, report) {
  // loading 加载中 / ready 可播放 / playing / paused / ended / blocked 浏览器还不允许出声 / error 文件打不开
  const audio = reactive({ state: "", progress: 0 });
  let el = null;
  let stageId = "";

  const set = (state) => {
    audio.state = state;
    if (stageId) report(stageId, state);
  };
  function unload() {
    if (el) {
      el.onplaying = el.onpause = el.onended = el.onerror = el.oncanplay = el.ontimeupdate = null;
      el.pause();
      el.removeAttribute("src");
      el.load();
    }
    el = null;
    stageId = "";
    audio.state = "";
    audio.progress = 0;
  }
  function load(s) {
    unload();
    if (!s) return;
    stageId = s.id;
    el = new Audio(withBase(s.audio_url));
    el.preload = "auto";
    el.muted = muted.value;
    el.oncanplay = () => audio.state === "loading" && set("ready");
    el.onplaying = () => set("playing");
    el.onpause = () => !el.ended && set("paused");
    el.onended = () => set("ended");
    el.onerror = () => set("error");
    el.ontimeupdate = () => (audio.progress = el.duration ? el.currentTime / el.duration : 0);
    set("loading");
  }
  async function control({ stageId: id, action }) {
    if (!el || id !== stageId) return;
    if (action === "status") return report(stageId, audio.state);
    if (action === "pause") return el.pause();
    if (action === "restart") el.currentTime = 0;
    try {
      await el.play();
    } catch (err) {
      if (err.name === "NotAllowedError") set("blocked");
      else if (err.name !== "AbortError") set("error");
    }
  }

  watch(() => stage.value && `${stage.value.id}|${stage.value.audio_url}|${stage.value.round_no}`, () => load(stage.value), { immediate: true });
  watch(muted, (m) => el && (el.muted = m));
  onBeforeUnmount(unload);
  return { audio, control };
}
