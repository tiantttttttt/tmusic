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
  <form class="flex gap-2 p-4 border-t border-zinc-800" @submit.prevent="send">
    <input
      v-model="input"
      type="text"
      maxlength="500"
      placeholder="说点什么，比如：来点爵士"
      class="flex-1 rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm"
    />
    <button
      type="submit"
      class="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium hover:bg-violet-500"
      :disabled="store.loading"
    >
      发送
    </button>
  </form>
</template>
