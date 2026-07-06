<script setup lang="ts">
import { RouterView } from 'vue-router';
import AppTabBar from './components/AppTabBar.vue';
import PetDecor from './components/PetDecor.vue';
</script>

<template>
  <div class="relative min-h-screen text-ink">
    <div class="pointer-events-none absolute right-4 top-3 z-10">
      <PetDecor variant="cat" size="sm" />
    </div>
    <main class="pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
      <RouterView />
    </main>
    <AppTabBar />
  </div>
</template>
