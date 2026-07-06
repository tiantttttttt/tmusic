<script setup lang="ts">
import { useRoute } from 'vue-router';

const route = useRoute();

const tabs = [
  { to: '/', label: '播放', icon: 'play' },
  { to: '/profile', label: '资料', icon: 'library' },
  { to: '/settings', label: '设置', icon: 'settings' },
] as const;

function isActive(path: string) {
  return route.path === path;
}
</script>

<template>
  <nav
    class="fixed inset-x-0 bottom-0 z-40 border-t border-white/70 bg-white/55 backdrop-blur-2xl safe-bottom shadow-dock"
  >
    <div class="mx-auto flex max-w-lg items-stretch justify-around px-2 pb-2 pt-1">
      <router-link
        v-for="tab in tabs"
        :key="tab.to"
        :to="tab.to"
        class="flex min-w-[72px] flex-col items-center gap-1 rounded-2xl px-3 py-2 transition-colors"
        :class="isActive(tab.to) ? 'text-accent-600' : 'text-ink-muted hover:text-ink-soft'"
      >
        <svg
          v-if="tab.icon === 'play'"
          viewBox="0 0 24 24"
          class="h-6 w-6"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M8 5.14v13.72L19 12 8 5.14z" />
        </svg>
        <svg
          v-else-if="tab.icon === 'library'"
          viewBox="0 0 24 24"
          class="h-6 w-6"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            d="M5 4h12a2 2 0 0 1 2 2v13.5L12 16.5 3 19.5V6a2 2 0 0 1 2-2zm13 3.5V19l2 .8V7.5H18z"
          />
        </svg>
        <svg
          v-else
          viewBox="0 0 24 24"
          class="h-6 w-6"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            d="M12 8.25a3.75 3.75 0 1 0 0 7.5 3.75 3.75 0 0 0 0-7.5ZM12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z"
          />
        </svg>
        <span class="text-[10px] font-medium tracking-wide">{{ tab.label }}</span>
      </router-link>
    </div>
  </nav>
</template>
