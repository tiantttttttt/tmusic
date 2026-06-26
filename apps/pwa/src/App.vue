<script setup lang="ts">
import { RouterView } from 'vue-router';
</script>

<template>
  <div class="min-h-screen flex flex-col">
    <header class="px-4 py-3 border-b border-zinc-800 flex gap-4 text-sm">
      <router-link to="/" class="hover:text-white text-zinc-400">Player</router-link>
      <router-link to="/profile" class="hover:text-white text-zinc-400">Profile</router-link>
      <router-link to="/settings" class="hover:text-white text-zinc-400">Settings</router-link>
    </header>
    <main class="flex-1">
      <RouterView />
    </main>
  </div>
</template>
