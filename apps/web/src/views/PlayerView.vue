<script setup lang="ts">
import { ref, watch, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import { usePlayerStore } from '../stores/player';
import { useMediaSession } from '../composables/useMediaSession';
import AlbumBackdrop from '../components/AlbumBackdrop.vue';
import NowPlaying from '../components/NowPlaying.vue';
import ChatInput from '../components/ChatInput.vue';
import StartButton from '../components/StartButton.vue';
import PetDecor from '../components/PetDecor.vue';

const store = usePlayerStore();
const { currentTrack, audioSrc, unlocked, loading, error, snapshot } = storeToRefs(store);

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
  if (!store.currentTrack) {
    store.error =
      '还没有可播放的歌曲。请先在设置页扫码登录网易云，并点击「同步歌单」。';
  }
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
  <div class="relative min-h-[calc(100vh-5.5rem)]">
    <AlbumBackdrop v-if="unlocked" :cover-url="currentTrack?.coverUrl" />
    <AlbumBackdrop v-else />

    <div v-if="!unlocked" class="relative flex min-h-[calc(100vh-5.5rem)] flex-col">
      <StartButton :loading="loading" @start="onStart" />
    </div>

    <div v-else class="relative flex min-h-[calc(100vh-5.5rem)] flex-col">
      <header class="flex items-center justify-between px-5 pt-5">
        <div>
          <p class="text-[11px] font-medium uppercase tracking-[0.22em] text-ink-muted">
            Claudio
          </p>
          <h2 class="mt-1 text-lg font-semibold tracking-tight text-ink">正在播放</h2>
        </div>
        <PetDecor variant="both" size="sm" />
      </header>

      <NowPlaying :track="currentTrack" :loading="loading" @next="onNext" />

      <div class="mt-auto space-y-2 px-4 pb-2">
        <p
          v-if="error"
          class="rounded-2xl border border-accent-200 bg-white/70 px-4 py-3 text-sm text-accent-700"
        >
          {{ error }}
        </p>
        <p
          v-if="snapshot.neteaseLogin === 'expired'"
          class="rounded-2xl border border-white/80 bg-white/55 px-4 py-3 text-sm text-ink-soft"
        >
          网易云登录已过期，请在设置页重新扫码并同步歌单。
        </p>
      </div>

      <audio ref="musicEl" class="hidden" crossorigin="anonymous" />
      <ChatInput />
    </div>
  </div>
</template>
