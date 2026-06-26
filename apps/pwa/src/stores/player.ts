import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { PlaybackSnapshot, Track } from '@claudio/shared';
import { api, resolveAudioStreamUrl } from '../api/client';

/** 播放器 Pinia store — 受控端，切歌/选曲均请求 Hub */
export const usePlayerStore = defineStore('player', () => {
  const snapshot = ref<PlaybackSnapshot & { neteaseLogin?: string }>({
    status: 'idle',
    currentTrack: null,
    queue: [],
  });
  const loading = ref(false);
  const error = ref<string | null>(null);
  const unlocked = ref(false);
  const lastSay = ref('');
  const audioSrc = ref('');
  let lastReportedSongId = '';

  const currentTrack = computed(() => snapshot.value.currentTrack);

  async function refreshStreamUrl(track: Track | null): Promise<void> {
    if (!track) {
      audioSrc.value = '';
      return;
    }
    audioSrc.value = await resolveAudioStreamUrl(track.id);
  }

  async function fetchNow(): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      snapshot.value = await api<PlaybackSnapshot & { neteaseLogin?: string }>('/api/now');
      await refreshStreamUrl(snapshot.value.currentTrack);
    } catch (e) {
      error.value = e instanceof Error ? e.message : '加载失败';
    } finally {
      loading.value = false;
    }
  }

  async function next(): Promise<void> {
    loading.value = true;
    try {
      snapshot.value = await api<PlaybackSnapshot>('/api/next', { method: 'POST' });
      lastReportedSongId = '';
      await refreshStreamUrl(snapshot.value.currentTrack);
    } finally {
      loading.value = false;
    }
  }

  async function chat(message: string): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      const res = await api<PlaybackSnapshot & { say: string; reason: string }>('/api/chat', {
        method: 'POST',
        body: JSON.stringify({ message }),
      });
      snapshot.value = res;
      if (res.say) lastSay.value = res.say;
      lastReportedSongId = '';
      await refreshStreamUrl(snapshot.value.currentTrack);
    } catch (e) {
      error.value = e instanceof Error ? e.message : '聊天失败';
    } finally {
      loading.value = false;
    }
  }

  async function reportPlaybackStarted(songId: string): Promise<void> {
    if (lastReportedSongId === songId) return;
    lastReportedSongId = songId;
    try {
      await api<{ ok: boolean }>('/api/playback-started', {
        method: 'POST',
        body: JSON.stringify({ songId }),
      });
    } catch {
      lastReportedSongId = '';
    }
  }

  function unlock(): void {
    unlocked.value = true;
  }

  async function onAudioError(): Promise<void> {
    await next();
  }

  return {
    snapshot,
    loading,
    error,
    unlocked,
    lastSay,
    currentTrack,
    audioSrc,
    fetchNow,
    next,
    chat,
    reportPlaybackStarted,
    unlock,
    onAudioError,
  };
});
