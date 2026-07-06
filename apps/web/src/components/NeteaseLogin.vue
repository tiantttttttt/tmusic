<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import { hub } from '../lib/hub-instance';

const { api } = hub;
import PetDecor from './PetDecor.vue';

const MUSIC_API = import.meta.env.VITE_MUSIC_API_BASE ?? 'http://127.0.0.1:3001';

const qrImg = ref('');
const phase = ref<'idle' | 'waiting' | 'success' | 'expired' | 'error'>('idle');
const message = ref('');
const syncing = ref(false);
const status = ref<{
  login: string;
  trackPool: { total: number; available: number };
  lastSync: string | null;
} | null>(null);

let pollTimer: ReturnType<typeof setInterval> | undefined;

async function refreshStatus() {
  try {
    status.value = await api<{
      login: string;
      trackPool: { total: number; available: number };
      lastSync: string | null;
    }>('/api/netease/status');
  } catch {
    /* ignore */
  }
}

async function musicFetch(path: string) {
  const url = `${MUSIC_API}${path}${path.includes('?') ? '&' : '?'}timestamp=${Date.now()}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`music-api ${res.status}`);
  return res.json();
}

function stopPoll() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = undefined;
}

async function saveCookie(cookie: string) {
  await api('/api/netease/session', {
    method: 'POST',
    body: JSON.stringify({ cookie }),
  });
  phase.value = 'success';
  message.value = '网易云已连接，请同步歌单后开始播放。';
  await refreshStatus();
}

async function startQrLogin() {
  stopPoll();
  phase.value = 'waiting';
  message.value = '请用网易云 App 扫描二维码';
  qrImg.value = '';

  try {
    const keyRes = await musicFetch('/login/qr/key');
    const key = keyRes.data?.unikey;
    if (!key) throw new Error('无法获取二维码');

    const qrRes = await musicFetch(`/login/qr/create?key=${encodeURIComponent(key)}&qrimg=true`);
    qrImg.value = qrRes.data?.qrimg ?? '';
    if (!qrImg.value) throw new Error('无法生成二维码');

    pollTimer = setInterval(async () => {
      try {
        const check = await musicFetch(
          `/login/qr/check?key=${encodeURIComponent(key)}&noCookie=true`,
        );
        if (check.code === 800) {
          phase.value = 'expired';
          message.value = '二维码已过期，请重新获取';
          stopPoll();
        }
        if (check.code === 803 && check.cookie) {
          stopPoll();
          await saveCookie(check.cookie);
        }
      } catch {
        phase.value = 'error';
        message.value = '扫码检测失败，请重试';
        stopPoll();
      }
    }, 2500);
  } catch (e) {
    phase.value = 'error';
    message.value = e instanceof Error ? e.message : '登录失败';
  }
}

async function syncPlaylists() {
  syncing.value = true;
  message.value = '';
  try {
    const res = await api<{ ok: boolean; trackCount: number }>('/api/playlists/sync', {
      method: 'POST',
    });
    message.value = `已同步 ${res.trackCount} 首歌曲到候选池`;
    await refreshStatus();
  } catch (e) {
    message.value = e instanceof Error ? e.message : '同步失败';
  } finally {
    syncing.value = false;
  }
}

onMounted(refreshStatus);
onUnmounted(stopPoll);
</script>

<template>
  <section class="glass-card overflow-hidden">
    <div class="flex items-center justify-between border-b border-white/60 px-4 py-3">
      <div>
        <p class="text-xs font-medium uppercase tracking-wide text-ink-muted">网易云</p>
        <p class="text-sm font-semibold text-ink">登录与歌单</p>
      </div>
      <PetDecor variant="both" size="sm" />
    </div>

    <div class="space-y-4 px-4 py-4">
      <div v-if="status" class="rounded-2xl bg-white/50 px-4 py-3 text-sm text-ink-soft">
        <p>
          登录：
          <span :class="status.login === 'ok' ? 'text-accent-600 font-medium' : 'text-ink-muted'">
            {{ status.login === 'ok' ? '已连接' : '未连接' }}
          </span>
        </p>
        <p class="mt-1">
          候选池：{{ status.trackPool.available }} / {{ status.trackPool.total }} 首可播
        </p>
      </div>

      <div v-if="qrImg" class="flex flex-col items-center gap-3">
        <img :src="qrImg" alt="网易云登录二维码" class="h-44 w-44 rounded-2xl bg-white p-2 shadow-soft" />
        <p class="text-center text-xs text-ink-muted">{{ message }}</p>
      </div>

      <p v-else-if="message" class="text-sm text-ink-soft">{{ message }}</p>

      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="rounded-full bg-accent-400 px-4 py-2 text-sm font-semibold text-white shadow-soft transition hover:bg-accent-500"
          @click="startQrLogin"
        >
          {{ phase === 'waiting' ? '刷新二维码' : '扫码登录' }}
        </button>
        <button
          type="button"
          class="rounded-full border border-white/80 bg-white/60 px-4 py-2 text-sm font-semibold text-ink transition hover:bg-white/80 disabled:opacity-40"
          :disabled="syncing || status?.login !== 'ok'"
          @click="syncPlaylists"
        >
          {{ syncing ? '同步中…' : '同步歌单' }}
        </button>
      </div>

      <p class="text-xs leading-relaxed text-ink-muted">
        之前在 qrlogin.html 扫过码也没关系——cookie 存在浏览器里，Hub 读不到。请在这里重新扫码，或同步歌单后再播放。
      </p>
    </div>
  </section>
</template>
