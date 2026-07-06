<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { getToken, setToken } from '../lib/hub-instance';
import NeteaseLogin from '../components/NeteaseLogin.vue';
import PetDecor from '../components/PetDecor.vue';

const token = ref('');
const saved = ref(false);

onMounted(() => {
  token.value = getToken();
});

function save() {
  setToken(token.value.trim());
  saved.value = true;
  window.setTimeout(() => {
    saved.value = false;
  }, 1800);
}
</script>

<template>
  <div class="relative min-h-[calc(100vh-5.5rem)] px-5 pb-6 pt-5">
    <header class="mb-6 flex items-start justify-between">
      <div>
        <p class="text-[11px] font-medium uppercase tracking-[0.22em] text-ink-muted">Settings</p>
        <h1 class="mt-1 text-3xl font-semibold tracking-tight text-ink">设置</h1>
      </div>
      <PetDecor variant="dog" size="md" />
    </header>

    <section class="glass-card mb-5 overflow-hidden">
      <div class="border-b border-white/60 px-4 py-3">
        <p class="text-xs font-medium uppercase tracking-wide text-ink-muted">连接 Hub</p>
      </div>
      <label class="block px-4 py-4">
        <span class="text-sm font-medium text-ink">Local Token</span>
        <p class="mt-1 text-xs leading-relaxed text-ink-soft">
          Hub 本地 API 密钥。运行 <code class="text-ink">pnpm --filter server dev</code> 后，在
          <code class="text-ink">.env</code> 复制 <code class="text-ink">LOCAL_TOKEN</code>。
        </p>
        <input
          v-model="token"
          type="password"
          autocomplete="off"
          class="mt-3 w-full rounded-2xl border border-white/80 bg-white/60 px-3 py-2.5 text-sm text-ink outline-none transition focus:border-accent-300"
        />
      </label>
      <div class="border-t border-white/60 px-4 py-3">
        <button
          type="button"
          class="w-full rounded-2xl bg-accent-400 py-2.5 text-sm font-semibold text-white shadow-soft transition hover:bg-accent-500"
          @click="save"
        >
          {{ saved ? '已保存 ✓' : '保存 Token' }}
        </button>
      </div>
    </section>

    <NeteaseLogin />
  </div>
</template>
