import type { MusicProvider, MusicProviderConfig } from './types.js';
import { NeteaseClient } from './netease/client.js';
import { searchTracks } from './netease/search.js';
import { getPlaylist, getUserPlaylists } from './netease/playlist.js';
import { getPlayUrl } from './netease/play-url.js';
import { getLoginStatus } from './netease/login-status.js';

/** 工厂：从 env MUSIC_API_BASE 创建网易云 Provider */
export function createNeteaseProvider(config: MusicProviderConfig): MusicProvider {
  const client = new NeteaseClient(config.baseUrl, config.getCookie);

  return {
    search: (keyword, limit) => searchTracks(client, keyword, limit),
    getPlaylist: (id) => getPlaylist(client, id),
    getUserPlaylists: () => getUserPlaylists(client),
    getPlayUrl: (trackId, quality) => getPlayUrl(client, trackId, quality),
    getLyric: async () => '',
    getLoginStatus: () => getLoginStatus(client),
  };
}

export * from './types.js';
export { NeteaseClient } from './netease/client.js';
export { isTrackAvailable } from './netease/play-url.js';
