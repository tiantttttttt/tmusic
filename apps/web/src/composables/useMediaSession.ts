import { watch, type Ref } from 'vue';
import type { Track } from '@claudio/shared';

/** MediaSession — 锁屏/通知栏显示曲目与控制 */
export function useMediaSession(
  track: Ref<Track | null | undefined>,
  onNext: () => void,
): void {
  if (!('mediaSession' in navigator)) return;

  watch(
    track,
    (t) => {
      if (!t) return;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.name,
        artist: t.artists,
        artwork: t.coverUrl ? [{ src: t.coverUrl, sizes: '512x512', type: 'image/jpeg' }] : [],
      });
    },
    { immediate: true },
  );

  navigator.mediaSession.setActionHandler('nexttrack', onNext);
}
