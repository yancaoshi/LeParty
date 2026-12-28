import { createApp } from "vue";
import "@shared/styles/base.css";

// ?demo=race 循环演示，?demo=stake 押分模拟到 200 颗再开跑，其余情况是正式大屏
const demo = new URLSearchParams(location.search).get("demo");
const page = demo === "race" ? import("./RaceDemo.vue") : demo === "stake" ? import("./RaceStakeDemo.vue") : import("./App.vue");
const { default: Root } = await page;
createApp(Root).mount("#app");
