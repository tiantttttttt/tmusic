import { createPlayerStore } from '@claudio/client-core';
import { hub } from '../lib/hub-instance';

/** 播放器 Pinia store — 业务逻辑在 @claudio/client-core，此处仅注入 PWA 的 HubClient */
export const usePlayerStore = createPlayerStore(hub);
