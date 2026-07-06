<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'cat' | 'dog' | 'both';
    size?: 'sm' | 'md' | 'lg';
  }>(),
  { variant: 'both', size: 'md' },
);

const sizeClass = {
  sm: 'h-10 w-10',
  md: 'h-14 w-14',
  lg: 'h-20 w-20',
};
</script>

<template>
  <div class="pointer-events-none flex items-end gap-2 opacity-80" aria-hidden="true">
    <svg
      v-if="variant === 'cat' || variant === 'both'"
      :class="sizeClass[size]"
      viewBox="0 0 64 64"
      fill="none"
    >
      <ellipse cx="32" cy="38" rx="18" ry="16" fill="#fff" fill-opacity="0.9" />
      <path
        d="M18 24 L24 12 L30 22 M34 22 L40 12 L46 24"
        stroke="#3b82f6"
        stroke-width="3"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <circle cx="26" cy="36" r="2.5" fill="#475569" />
      <circle cx="38" cy="36" r="2.5" fill="#475569" />
      <path d="M28 44 Q32 47 36 44" stroke="#2563eb" stroke-width="2" stroke-linecap="round" />
      <path d="M30 40 L34 40" stroke="#bfdbfe" stroke-width="1.5" stroke-linecap="round" />
    </svg>

    <svg
      v-if="variant === 'dog' || variant === 'both'"
      :class="sizeClass[size]"
      viewBox="0 0 64 64"
      fill="none"
    >
      <ellipse cx="32" cy="38" rx="19" ry="16" fill="#fff" fill-opacity="0.9" />
      <ellipse cx="16" cy="34" rx="7" ry="10" fill="#dbeafe" />
      <ellipse cx="48" cy="34" rx="7" ry="10" fill="#dbeafe" />
      <circle cx="26" cy="36" r="2.5" fill="#475569" />
      <circle cx="38" cy="36" r="2.5" fill="#475569" />
      <ellipse cx="32" cy="43" rx="4" ry="3" fill="#60a5fa" />
      <path d="M29 44 H35" stroke="#2563eb" stroke-width="1.5" stroke-linecap="round" />
    </svg>
  </div>
</template>
