<script setup lang="ts">
import { ref, watch, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import { usePlayerStore } from '../stores/player';
import { useMediaSession } from '../composables/useMediaSession';
import NowPlaying from '../components/NowPlaying.vue';
import ChatInput from '../components/ChatInput.vue';
import StartButton from '../components/StartButton.vue';

const store = usePlayerStore();
const { currentTrack, audioSrc, unlocked, loading, error, lastSay, snapshot } =
  storeToRefs(store);

const musicEl = ref<HTMLAudioElement | null>(null);

useMediaSession(currentTrack, () => void store.next());

async function playCurrent() {
  if (!musicEl.value?.src) return;
  try {
    await musicEl.value.play();
  } catch {
    /* autoplay blocked */
  }
}

async function onStart() {
  store.unlock();
  await store.fetchNow();
  if (!store.currentTrack) await store.next();
  await playCurrent();
}

watch(audioSrc, async (src) => {
  if (!musicEl.value || !src || !unlocked.value) return;
  musicEl.value.src = src;
  await playCurrent();
});

onMounted(() => {
  musicEl.value?.addEventListener('error', () => void store.onAudioError());
  musicEl.value?.addEventListener('playing', () => {
    const id = store.currentTrack?.id;
    if (id) void store.reportPlaybackStarted(id);
  });
});

async function onNext() {
  await store.next();
  await playCurrent();
}
</script>

<template>
  <div class="flex flex-col min-h-[70vh]">
    <div v-if="!unlocked" class="flex-1 flex flex-col items-center justify-center">
      <StartButton :loading="loading" @start="onStart" />
    </div>
    <template v-else>
      <NowPlaying :track="currentTrack" :loading="loading" @next="onNext" />
      <p v-if="lastSay" class="px-4 text-sm text-zinc-400 italic">DJ：{{ lastSay }}</p>
      <p v-if="error" class="px-4 text-sm text-red-400">{{ error }}</p>
      <p v-if="snapshot.neteaseLogin === 'expired'" class="px-4 text-sm text-amber-400">
        网易云登录已过期，请在 Settings 配置并重新 sync 歌单
      </p>
      <audio ref="musicEl" class="hidden" crossorigin="anonymous" />
      <ChatInput />
    </template>
  </div>
</template>
