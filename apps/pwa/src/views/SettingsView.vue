<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { getToken, setToken } from '../api/client';

const token = ref('');

onMounted(() => {
  token.value = getToken();
});

function save() {
  setToken(token.value.trim());
  alert('已保存 Local Token');
}
</script>

<template>
  <div class="p-6 max-w-lg space-y-4">
    <h1 class="text-xl font-semibold">Settings</h1>
    <p class="text-sm text-zinc-400">
      填入 Hub 启动时生成的 <code class="text-zinc-300">LOCAL_TOKEN</code>（见终端或 .env）
    </p>
    <label class="block text-sm">
      X-Local-Token
      <input
        v-model="token"
        type="password"
        class="mt-1 w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2"
      />
    </label>
    <button
      type="button"
      class="rounded-lg bg-violet-600 px-4 py-2 text-sm"
      @click="save"
    >
      保存
    </button>
    <section class="text-sm text-zinc-500 pt-4 border-t border-zinc-800">
      <p>1. 启动 docker compose up -d（music-api）</p>
      <p>2. 扫码登录网易云 API</p>
      <p>3. POST /api/playlists/sync 同步歌单（可用 curl）</p>
    </section>
  </div>
</template>
