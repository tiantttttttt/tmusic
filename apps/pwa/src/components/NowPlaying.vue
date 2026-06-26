<script setup lang="ts">
import type { Track } from '@claudio/shared';

defineProps<{
  track: Track | null | undefined;
  loading?: boolean;
}>();
defineEmits<{ next: [] }>();
</script>

<template>
  <div class="flex flex-col items-center gap-4 p-6">
    <div
      class="w-48 h-48 rounded-xl bg-zinc-800 overflow-hidden flex items-center justify-center"
    >
      <img
        v-if="track?.coverUrl"
        :src="track.coverUrl"
        :alt="track.name"
        class="w-full h-full object-cover"
      />
      <span v-else class="text-4xl text-zinc-600">♪</span>
    </div>
    <div class="text-center">
      <h1 class="text-xl font-semibold">{{ track?.name ?? '暂无播放' }}</h1>
      <p class="text-zinc-400 text-sm mt-1">{{ track?.artists ?? '—' }}</p>
    </div>
    <button
      type="button"
      class="rounded-lg border border-zinc-600 px-6 py-2 text-sm hover:bg-zinc-800"
      :disabled="loading"
      @click="$emit('next')"
    >
      下一首
    </button>
  </div>
</template>
