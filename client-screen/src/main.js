import { createApp } from "vue";
import "@shared/styles/base.css";

// ?demo=race 循环播放弹珠赛跑，其余情况是正式大屏
const demo = new URLSearchParams(location.search).get("demo") === "race";
const { default: Root } = await (demo ? import("./RaceDemo.vue") : import("./App.vue"));
createApp(Root).mount("#app");
