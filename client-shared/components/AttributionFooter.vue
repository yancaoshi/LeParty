<template>
  <!-- 作者署名：依据 NOTICE（AGPL-3.0 第 7 条 b 款）须保留 -->
  <footer class="text-center text-xs leading-relaxed text-slate-400" translate="no">
    <div>由 <b class="font-bold text-slate-300">{{ a.product }}</b> 提供支持 · © 2026
      <a v-if="a.website" :href="a.website" target="_blank" rel="noopener" class="underline">{{ a.author }}</a>
      <template v-else>{{ a.author }}</template>
    </div>
    <div v-if="a.contact">联系作者：<a :href="`mailto:${a.contact}`" class="underline">{{ a.contact }}</a></div>
    <div>
      <a v-if="a.sourceUrl" :href="a.sourceUrl" target="_blank" rel="noopener" class="underline">获取源码</a>
      <template v-if="a.sourceUrl"> · </template>AGPL-3.0 开源许可 · 不提供任何担保
    </div>
  </footer>
</template>

<script setup>
import { ATTRIBUTION as a } from "../attribution.js";
</script>
