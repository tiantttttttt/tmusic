<script setup lang="ts">
defineProps<{ loading?: boolean }>();
defineEmits<{ start: [] }>();
</script>

<template>
  <div class="flex min-h-[calc(100vh-5.5rem)] flex-col items-center justify-center px-6 text-center">
    <div
      class="mb-6 flex h-28 w-28 items-center justify-center rounded-[2rem] bg-white/70 shadow-soft ring-1 ring-white"
    >
      <span class="text-4xl">🎧</span>
    </div>
    <h1 class="text-3xl font-semibold tracking-tight text-ink">Claudio</h1>
    <p class="mt-2 max-w-xs text-balance text-sm leading-relaxed text-ink-soft">
      简洁清爽的个人电台，和小猫小狗一起听。
    </p>
    <button
      type="button"
      class="mt-10 inline-flex items-center gap-3 rounded-full bg-accent-400 px-8 py-3.5 text-base font-semibold text-white shadow-soft transition hover:bg-accent-500 disabled:opacity-50"
      :disabled="loading"
      @click="$emit('start')"
    >
      <svg viewBox="0 0 24 24" class="h-5 w-5 fill-current" aria-hidden="true">
        <path d="M8 5.14v13.72L19 12 8 5.14z" />
      </svg>
      {{ loading ? '准备中…' : '开始收听' }}
    </button>
    <p class="mt-4 text-xs text-ink-muted">首次播放需点击（浏览器 autoplay 策略）</p>
  </div>
</template>
