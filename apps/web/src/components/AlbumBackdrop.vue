<script setup lang="ts">
defineProps<{
  coverUrl?: string | null;
}>();
</script>

<template>
  <div class="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
    <div
      class="absolute inset-0 bg-gradient-to-b from-accent-50/90 via-accent-100/80 to-accent-200/90"
    />
    <img
      v-if="coverUrl"
      :src="coverUrl"
      alt=""
      aria-hidden="true"
      class="absolute inset-0 h-full w-full scale-125 object-cover opacity-25 blur-3xl saturate-125"
    />
    <div
      class="absolute -left-8 top-16 rotate-[-12deg] opacity-40"
    >
      <svg viewBox="0 0 120 120" class="h-28 w-28" fill="none">
        <circle cx="60" cy="60" r="52" stroke="#bfdbfe" stroke-width="2" stroke-dasharray="6 8" />
        <text x="60" y="68" text-anchor="middle" fill="#93c5fd" font-size="28">♪</text>
      </svg>
    </div>
    <div class="absolute -right-6 bottom-32 rotate-[8deg] opacity-35">
      <svg viewBox="0 0 80 80" class="h-20 w-20" fill="none">
        <path
          d="M10 40 C20 10, 60 10, 70 40 C60 70, 20 70, 10 40"
          fill="#fff"
          fill-opacity="0.35"
        />
      </svg>
    </div>
  </div>
</template>
