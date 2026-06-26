import { ref, onMounted, onUnmounted, watch, type Ref } from 'vue';

/** 双 audio 轨：music 播歌，speech 预留 Phase 2 口播 ducking */
export function useAudio(musicSrc: Ref<string>) {
  const musicAudio = ref<HTMLAudioElement | null>(null);
  const speechAudio = ref<HTMLAudioElement | null>(null);

  onMounted(() => {
    musicAudio.value = new Audio();
    speechAudio.value = new Audio();
    musicAudio.value.crossOrigin = 'anonymous';
  });

  watch(musicSrc, (src) => {
    if (!musicAudio.value || !src) return;
    musicAudio.value.src = src;
  });

  async function playMusic(): Promise<void> {
    if (!musicAudio.value?.src) return;
    await musicAudio.value.play();
  }

  function pauseMusic(): void {
    musicAudio.value?.pause();
  }

  onUnmounted(() => {
    musicAudio.value?.pause();
    speechAudio.value?.pause();
  });

  return { musicAudio, speechAudio, playMusic, pauseMusic };
}
