<script setup lang="ts">
import { ref } from 'vue';
import { usePlayerStore } from '../stores/player';

const store = usePlayerStore();
const input = ref('');

async function send() {
  const msg = input.value.trim();
  if (!msg) return;
  input.value = '';
  await store.chat(msg);
}
</script>

<template>
  <div class="glass-panel mx-4 mb-3 rounded-3xl px-4 py-3">
    <p v-if="store.lastSay" class="mb-3 line-clamp-2 text-sm leading-relaxed text-ink-soft">
      <span class="font-medium text-accent-600">DJ · </span>{{ store.lastSay }}
    </p>
    <form class="flex items-center gap-2" @submit.prevent="send">
      <input
        v-model="input"
        type="text"
        maxlength="500"
        placeholder="说点什么，比如：来点爵士"
        class="min-w-0 flex-1 rounded-full border border-white/80 bg-white/60 px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 outline-none transition focus:border-accent-300 focus:bg-white/80"
      />
      <button
        type="submit"
        class="shrink-0 rounded-full bg-accent-400 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-500 disabled:opacity-40"
        :disabled="store.loading || !input.trim()"
      >
        发送
      </button>
    </form>
  </div>
</template>
