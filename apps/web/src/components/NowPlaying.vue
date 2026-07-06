<script setup lang="ts">
import type { Track } from '@claudio/shared';
import PetDecor from './PetDecor.vue';

defineProps<{
  track: Track | null | undefined;
  loading?: boolean;
}>();
defineEmits<{ next: [] }>();
</script>

<template>
  <section class="flex flex-1 flex-col items-center justify-center px-6 pb-4 pt-6">
    <div class="mb-3 flex w-full max-w-md items-center justify-between px-1">
      <PetDecor variant="cat" size="sm" />
      <PetDecor variant="dog" size="sm" />
    </div>

    <div
      class="relative aspect-square w-[min(78vw,300px)] overflow-hidden rounded-[1.75rem] bg-white/50 shadow-soft ring-1 ring-white"
    >
      <img
        v-if="track?.coverUrl"
        :src="track.coverUrl"
        :alt="track.name"
        class="h-full w-full object-cover"
      />
      <div
        v-else
        class="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-white/70 to-accent-100/80"
      >
        <span class="text-4xl opacity-60">♪</span>
        <span class="text-xs text-ink-muted">等待选曲</span>
      </div>
      <div
        v-if="loading"
        class="absolute inset-0 flex items-center justify-center bg-white/40 backdrop-blur-sm"
      >
        <span
          class="h-8 w-8 animate-spin rounded-full border-2 border-accent-200 border-t-accent-500"
        />
      </div>
    </div>

    <div class="mt-7 w-full max-w-md text-center">
      <p class="text-[11px] font-medium uppercase tracking-[0.22em] text-accent-500">
        Now Playing
      </p>
      <h1
        class="mt-2 line-clamp-2 text-balance text-[1.55rem] font-semibold leading-tight tracking-tight text-ink"
      >
        {{ track?.name ?? '暂无播放' }}
      </h1>
      <p class="mt-2 line-clamp-1 text-base text-ink-soft">
        {{ track?.artists ?? '去设置页登录并同步歌单' }}
      </p>
    </div>

    <button
      type="button"
      class="mt-9 flex h-14 w-14 items-center justify-center rounded-full bg-white text-accent-600 shadow-soft ring-1 ring-white transition hover:scale-105 active:scale-95 disabled:opacity-40"
      :disabled="loading"
      aria-label="下一首"
      @click="$emit('next')"
    >
      <svg viewBox="0 0 24 24" class="h-7 w-7 fill-current" aria-hidden="true">
        <path d="M6 6h2v12H6V6zm3.5 6 8.5 6V6l-8.5 6z" />
      </svg>
    </button>
  </section>
</template>
