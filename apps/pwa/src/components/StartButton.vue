<script setup lang="ts">
defineProps<{ loading?: boolean }>();
defineEmits<{ start: [] }>();
</script>

<template>
  <button
    type="button"
    class="rounded-full bg-violet-600 px-8 py-3 text-lg font-semibold hover:bg-violet-500 disabled:opacity-50"
    :disabled="loading"
    @click="$emit('start')"
  >
    开始收听
  </button>
  <p class="mt-3 text-xs text-zinc-500">首次播放需点击（移动端 autoplay 策略）</p>
</template>
