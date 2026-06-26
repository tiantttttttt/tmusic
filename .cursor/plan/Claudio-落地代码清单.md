# Claudio 落地代码详细清单

> 依据：[个人AI音乐电台-Claudio-设计方案.md](./个人AI音乐电台-Claudio-设计方案.md) + 审查优化（P0 安全/Coordinator、P1 成本/可观测）  
> 原则：**先竖切 Phase 1 MVP，再叠 Phase 2/3**；Phase 1 不建 PluginRegistry/Pipeline 框架。

---

## 0. 总览

### 0.1 实施顺序（唯一权威）

```text
Step 0  脚手架
Step 1  music-api + music-provider
Step 2  hub 骨架 + SQLite + 安全中间件
Step 3  queue + router + coordinator + stream
Step 4  track_pool + 歌单同步
Step 5  context 组装
Step 6  llm-adapter + 校验
Step 7  POST /api/chat + 降级
Step 8  Vue PWA 壳
Step 9  Player MVP
Step 10 context-compress + 生产托管
── Phase 1 里程碑：页面可听 ──
Step 11–15  TTS / WS / Scheduler / memory / sync-worker
Step 16–20  多模型 / 飞书 / UPnP
```

### 0.2 定稿目录树（Phase 1 结束时应有）

```text
tmusic/
├── package.json
├── pnpm-workspace.yaml
├── .env.example
├── .gitignore
├── docker-compose.yml
├── data/
│   ├── dj-persona.md
│   ├── taste.md
│   ├── routines.md
│   ├── mood-rules.md
│   ├── playlists.json
│   ├── memory/                    # Phase 2
│   └── state.db                   # gitignore
├── cache/tts/                     # gitignore
├── apps/
│   ├── hub/
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── vitest.config.ts
│   │   ├── migrations/
│   │   │   └── 001_init.sql
│   │   └── src/
│   │       ├── index.ts           # Fastify 启动
│   │       ├── config.ts          # env 解析
│   │       ├── db.ts              # better-sqlite3 + WAL
│   │       ├── api/
│   │       │   ├── health.ts
│   │       │   ├── now.ts
│   │       │   ├── next.ts
│   │       │   ├── chat.ts
│   │       │   ├── stream.ts
│   │       │   ├── playlists.ts
│   │       │   └── register.ts    # 路由注册
│   │       ├── middleware/
│   │       │   ├── local-auth.ts
│   │       │   ├── rate-limit.ts
│   │       │   └── trace-id.ts
│   │       ├── coordinator/
│   │       │   ├── playback-coordinator.ts
│   │       │   ├── types.ts
│   │       │   └── dedupe.ts
│   │       ├── queue/
│   │       │   └── playback-queue.ts
│   │       ├── router/
│   │       │   └── intent-router.ts
│   │       ├── context/
│   │       │   ├── assemble-raw.ts
│   │       │   └── compress.ts      # Step 10 或 packages/context-compress
│   │       ├── llm/
│   │       │   └── runner.ts        # 调 packages/llm-adapter
│   │       ├── fallback/
│   │       │   └── fallback-chain.ts
│   │       ├── ws/
│   │       │   └── stream.ts        # Phase 2 Step 12
│   │       ├── scheduler/           # Phase 2 Step 13
│   │       └── tts/                 # Phase 2 Step 11
│   └── pwa/
│       ├── package.json
│       ├── vite.config.ts
│       ├── tailwind.config.js
│       └── src/
│           ├── main.ts
│           ├── App.vue
│           ├── router/index.ts
│           ├── api/client.ts
│           ├── stores/player.ts
│           ├── composables/
│           │   ├── useAudio.ts
│           │   ├── useMediaSession.ts
│           │   └── useStream.ts     # Phase 2
│           ├── views/
│           │   ├── PlayerView.vue
│           │   ├── ProfileView.vue
│           │   └── SettingsView.vue
│           └── components/
│               ├── NowPlaying.vue
│               ├── ChatInput.vue
│               └── StartButton.vue
├── packages/
│   ├── shared/
│   │   └── src/
│   │       ├── index.ts
│   │       ├── types/
│   │       │   ├── track.ts
│   │       │   ├── playlist.ts
│   │       │   ├── claudio-output.ts
│   │       │   └── api.ts
│   │       └── schemas/
│   │           ├── claudio-output.schema.ts
│   │           └── chat.schema.ts
│   ├── music-provider/
│   │   └── src/
│   │       ├── index.ts
│   │       ├── types.ts
│   │       ├── netease/
│   │       │   ├── client.ts
│   │       │   ├── search.ts
│   │       │   ├── playlist.ts
│   │       │   ├── play-url.ts
│   │       │   └── login-status.ts
│   │       └── __tests__/
│   ├── track-pool/
│   │   └── src/
│   │       ├── index.ts
│   │       ├── upsert.ts
│   │       ├── availability.ts
│   │       ├── pick-candidates.ts
│   │       └── __tests__/
│   └── llm-adapter/
│       └── src/
│           ├── index.ts
│           ├── normalize-messages.ts
│           ├── providers/deepseek.ts
│           ├── validate-output.ts
│           └── __tests__/
└── services/music-api/            # docker volume only
```

### 0.3 环境变量（`.env.example`）

```env
# Hub
HOST=127.0.0.1
PORT=3000
LOCAL_TOKEN=                        # 空则首次启动自动生成
DATA_DIR=./data
DB_PATH=./data/state.db

# Music
MUSIC_API_BASE=http://127.0.0.1:3001
DEFAULT_PLAYLIST_IDS=               # 逗号分隔

# LLM (Phase 1: deepseek only)
LLM_MODE=api
LLM_PROVIDER=deepseek
LLM_MODEL=deepseek-chat
LLM_API_KEY=
LLM_BASE_URL=https://api.deepseek.com/v1

# TTS (Phase 2)
FISH_API_KEY=
FISH_VOICE_ID=

# External (Phase 2/3)
OPENWEATHER_API_KEY=
FEISHU_APP_ID=
FEISHU_APP_SECRET=
```

### 0.4 数据库迁移 `001_init.sql`

```sql
PRAGMA journal_mode=WAL;

CREATE TABLE IF NOT EXISTS track_pool (
  song_id       TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  artists       TEXT NOT NULL,
  album         TEXT,
  source        TEXT,
  playlist_ids  TEXT,           -- JSON array
  tags          TEXT,           -- JSON array
  available     INTEGER NOT NULL DEFAULT 0,
  fee           INTEGER,
  duration_ms   INTEGER,
  play_count    INTEGER NOT NULL DEFAULT 0,
  skip_count    INTEGER NOT NULL DEFAULT 0,
  last_played_at TEXT,
  added_at      TEXT NOT NULL,
  refreshed_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_track_pool_available ON track_pool(available);
CREATE INDEX IF NOT EXISTS idx_track_pool_last_played ON track_pool(last_played_at);

CREATE TABLE IF NOT EXISTS play_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  song_id    TEXT NOT NULL,
  played_at  TEXT NOT NULL,
  trigger    TEXT NOT NULL,
  skipped    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  role       TEXT NOT NULL,
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS usage_log (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  provider          TEXT NOT NULL,
  scene             TEXT NOT NULL,
  prompt_tokens     INTEGER,
  completion_tokens INTEGER,
  tts_chars         INTEGER,
  cost_est          REAL,
  created_at        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS prefs (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS playback_state (
  id              INTEGER PRIMARY KEY CHECK (id = 1),
  status          TEXT NOT NULL,
  current_track   TEXT,         -- JSON TrackSnapshot
  queue           TEXT NOT NULL, -- JSON QueueItem[]
  updated_at      TEXT NOT NULL
);
```

---

## Step 0 — Monorepo 脚手架

### 创建文件

| 文件 | 内容要点 |
|------|----------|
| `package.json` | `"private": true`；scripts: `dev`, `test`, `build` |
| `pnpm-workspace.yaml` | `apps/*`, `packages/*` |
| `.gitignore` | `.env`, `node_modules`, `data/state.db*`, `cache/`, `dist/` |
| `.env.example` | 见 0.3 |
| `docker-compose.yml` | 仅 `music-api` 占位 |
| `packages/shared/package.json` | `"name": "@claudio/shared"`, `"type": "module"` |
| `packages/shared/src/types/track.ts` | `Track`, `PlayUrl`, `AudioQuality` |
| `packages/shared/src/types/claudio-output.ts` | `ClaudioOutput`, `PlayItem` |
| `packages/shared/src/schemas/claudio-output.schema.ts` | Zod：`say`, `play[].id`, `reason`, `segue?`, `search?` |
| `packages/shared/src/schemas/chat.schema.ts` | `{ message: string.max(500) }` |
| `data/dj-persona.md` 等 | 种子语料（空模板即可） |
| `data/playlists.json` | `[]` |

### 依赖（根 + shared）

```json
// packages/shared
{ "dependencies": { "zod": "^3.x" } }
```

### 验收

- [ ] `pnpm install` 成功
- [ ] `import { ClaudioOutputSchema } from '@claudio/shared'` 在 hub/pwa 可解析

---

## Step 1 — 网易云 + MusicProvider

### 创建文件

| 文件 | 导出 / 职责 |
|------|-------------|
| `docker-compose.yml` | `binaryify/netease_cloud_music_api`；端口 `3001:3000`；volume `./services/music-api/cookie` |
| `packages/music-provider/src/types.ts` | `MusicProvider` 接口 |
| `packages/music-provider/src/netease/client.ts` | `fetch(base + path)` 封装 |
| `packages/music-provider/src/netease/search.ts` | `GET /search?keywords=` → `Track[]` |
| `packages/music-provider/src/netease/playlist.ts` | `getPlaylist`, `getUserPlaylists` |
| `packages/music-provider/src/netease/play-url.ts` | `GET /song/url?id=` → `{ url, expireAt }` |
| `packages/music-provider/src/netease/login-status.ts` | `GET /login/status` |
| `packages/music-provider/src/index.ts` | `createNeteaseProvider(config)` |
| `packages/music-provider/src/__tests__/play-url.test.ts` | mock 空 url / 付费 / 可播 |

### MusicProvider 接口

```typescript
interface MusicProvider {
  search(keyword: string, limit?: number): Promise<Track[]>;
  getPlaylist(id: string): Promise<Playlist>;
  getUserPlaylists(): Promise<PlaylistMeta[]>;
  getPlayUrl(trackId: string, quality?: string): Promise<PlayUrl>;
  getLoginStatus(): Promise<'ok' | 'expired' | 'unknown'>;
}
```

### 验收

- [ ] `docker compose up -d` → `curl localhost:3001/search?keywords=test` 有响应
- [ ] 扫码登录后 Cookie 持久化
- [ ] `getPlayUrl` 对真实 id 返回非空 url
- [ ] `pnpm --filter music-provider test` 通过

---

## Step 2 — Hub 骨架 + SQLite + 安全

### 创建文件

| 文件 | 职责 |
|------|------|
| `apps/hub/package.json` | fastify, @fastify/cors, better-sqlite3, pino, zod |
| `apps/hub/src/config.ts` | 读 env；无 `LOCAL_TOKEN` 时生成 UUID 写 `.env` |
| `apps/hub/src/db.ts` | 打开 DB、跑 migration、导出 `db` |
| `apps/hub/src/index.ts` | 创建 Fastify；注册 middleware + routes；listen `HOST:PORT` |
| `apps/hub/src/middleware/local-auth.ts` | 校验 `X-Local-Token`；豁免 `GET /health`, 静态 |
| `apps/hub/src/middleware/rate-limit.ts` | 内存 map：10 req/min/token |
| `apps/hub/src/middleware/trace-id.ts` | 生成/透传 `X-Trace-Id` |
| `apps/hub/src/api/health.ts` | 聚合状态（Step 2 先返回 `{ status: 'ok' }`） |
| `apps/hub/src/api/now.ts` | mock `{ track: null, status: 'idle' }` |
| `apps/hub/src/api/register.ts` | 统一注册路由 |

### GET /health（Step 2 最小 → Step 4 后完善）

```typescript
// Step 2
{ status: 'ok', hub: 'ok', uptimeSec: number }

// Step 4+ 完善
{
  status: 'ok' | 'degraded' | 'down',
  musicApi: 'ok' | 'unreachable',
  neteaseLogin: 'ok' | 'expired' | 'unknown',
  trackPool: { total: number, available: number, lastSync: string | null }
}
```

### 验收

- [ ] `pnpm --filter hub dev` → `curl localhost:3000/health` → ok
- [ ] 无 token 访问 `/api/now` → 401
- [ ] 带 `X-Local-Token` → 200
- [ ] 默认 bind `127.0.0.1`

---

## Step 3 — 队列 + Router + Coordinator + Stream

### 创建文件

| 文件 | 职责 |
|------|------|
| `apps/hub/src/queue/playback-queue.ts` | `enqueue`, `next`, `skip`, `getSnapshot`, `persist` |
| `apps/hub/src/coordinator/playback-coordinator.ts` | `handle(event)` + AsyncMutex |
| `apps/hub/src/coordinator/dedupe.ts` | scene 60s 去重 |
| `apps/hub/src/coordinator/types.ts` | `ChatCommand`, `NextCommand`, `PlaybackSnapshot` |
| `apps/hub/src/router/intent-router.ts` | 正则分流（零 token） |
| `apps/hub/src/api/next.ts` | `POST /api/next` → coordinator |
| `apps/hub/src/api/stream.ts` | `GET /api/stream?id=` → 302 或 Range 代理 |
| `apps/hub/src/__tests__/coordinator.test.ts` | 10 并发 next |

### intent-router 规则（Phase 1）

```typescript
// 命中则返回 { type: 'DIRECT', action: 'next' | 'pause' | 'play_playlist' }
/^下一首|next$/i
/^暂停|pause$/i
/^播放\s*(.+)/

// 未命中 → { type: 'LLM' }
```

### PlaybackCoordinator.handle

```typescript
type PlaybackCommand =
  | { type: 'NEXT' }
  | { type: 'CHAT'; message: string; scene?: string }
  | { type: 'SKIP'; reason: string }
  | { type: 'AUDIO_ERROR'; songId: string }
  | { type: 'SCHEDULER'; scene: string }  // Phase 2
```

### GET /api/stream

```typescript
// 1. 校验 songId ∈ track_pool AND available=1（Step 4 后有池；Step 3 可先跳过校验）
// 2. musicProvider.getPlayUrl(id)
// 3. 302 redirect 到 url；失败则 404
// 4. 可选 fallback：Hub 代理 + Range 头
```

### playback_state 持久化

- 每次 queue 变更 → upsert `playback_state`
- Hub 启动 → 读快照 → `status='paused'` → 后续 WS 广播 `RESUME_REQUIRED`（Phase 2）

### 验收

- [ ] `POST /api/next` 换歌，`GET /api/now` 返回当前 track
- [ ] `<audio src="/api/stream?id=...">` 可播
- [ ] 10 并发 next 测试通过
- [ ] 非法 stream id → 404（Step 4 后）

---

## Step 4 — track_pool + 歌单同步

### 创建文件

| 文件 | 职责 |
|------|------|
| `packages/track-pool/src/upsert.ts` | 批量 upsert，按 song_id 去重 |
| `packages/track-pool/src/availability.ts` | 批量 `getPlayUrl`，标 `available`/`fee` |
| `packages/track-pool/src/pick-candidates.ts` | `pickCandidates({ mood, timeOfDay, limit })` |
| `packages/track-pool/src/index.ts` | 统一导出 |
| `apps/hub/src/api/playlists.ts` | `GET /api/playlists`, `POST /api/playlists/sync` |
| `data/playlists.json` | sync 写入快照 |

### pickCandidates 粗筛逻辑

```typescript
// WHERE available = 1
// ORDER BY last_played_at ASC NULLS FIRST  -- 少播优先
// 可选：tags/mood 匹配 routines 时段
// LIMIT 40~80
```

### POST /api/playlists/sync 流程

```text
1. login/status → expired 则 prefs.netease_login='expired' + 4xx
2. user/playlist → 过滤 DEFAULT_PLAYLIST_IDS
3. playlist/detail → upsert track_pool
4. availability.checkBatch → 更新 available
5. 写 playlists.json 快照
6. prefs.last_pool_sync = ISO8601
```

### 验收

- [ ] sync 后 `track_pool` 有数据
- [ ] `pickCandidates` 返回 40–80 条 available 曲目
- [ ] `/health` 含 trackPool 统计
- [ ] `pnpm --filter track-pool test` 通过

---

## Step 5 — Context 组装

### 创建文件

| 文件 | 职责 |
|------|------|
| `apps/hub/src/context/assemble-raw.ts` | 七段 → `AssembledContext` |
| `apps/hub/src/context/segments/system.ts` | 读 `dj-persona.md` |
| `apps/hub/src/context/segments/corpus.ts` | taste / routines / mood-rules |
| `apps/hub/src/context/segments/memory.ts` | 最近 messages + play_log |
| `apps/hub/src/context/segments/track-pool.ts` | 调 pickCandidates |
| `apps/hub/src/context/segments/environment.ts` | 当前时间（Phase 1） |
| `apps/hub/src/context/segments/user-input.ts` | 用户 message |
| `apps/hub/src/context/to-messages.ts` | 合并为 **一条** system + user 对话 |

### assembleRaw 签名

```typescript
function assembleRaw(input: {
  trigger: 'chat' | 'scheduler' | 'router';
  userInput?: string;
  scene?: string;
}): Promise<{ messages: ChatMessage[]; candidateIds: Set<string> }>
```

### 验收

- [ ] debug CLI/script 输出含人设 + 候选 id 列表 + 最近播放
- [ ] `candidateIds.size` 在 40–80
- [ ] messages 仅 1 条 system（合并后）

---

## Step 6 — LLM 适配 + 校验

### 创建文件

| 文件 | 职责 |
|------|------|
| `packages/llm-adapter/src/normalize-messages.ts` | 合并 system；provider 能力表 |
| `packages/llm-adapter/src/providers/deepseek.ts` | OpenAI 兼容 `chat/completions` |
| `packages/llm-adapter/src/validate-output.ts` | Zod + `id ∈ candidateIds` |
| `packages/llm-adapter/src/index.ts` | `complete()`, `parseClaudioOutput()` |
| `apps/hub/src/llm/runner.ts` | 重试 1 次；写 messages + usage_log |
| `apps/hub/src/llm/token-counter.ts` | gpt-tokenizer 估算 |

### normalizeMessages 规则

```typescript
// 所有 role=system → 合并为 messages[0]
// 其余仅 user/assistant 交替
// 禁止 messages[1].role === 'system'
```

### usage_log 写入

```typescript
db.prepare(`INSERT INTO usage_log ...`).run({
  provider: 'deepseek',
  scene: 'chat',
  prompt_tokens, completion_tokens,
  cost_est: prompt * 0.001 + completion * 0.002  // 按价目表
})
```

### 验收

- [ ] 脚本：`complete()` → 合法 ClaudioOutput，id 均在 candidateIds
- [ ] 故意传 2 条 system → normalize 后 API 不 400
- [ ] usage_log 有记录
- [ ] `pnpm --filter llm-adapter test` 通过

---

## Step 7 — POST /api/chat + 降级

### 创建文件

| 文件 | 职责 |
|------|------|
| `apps/hub/src/fallback/fallback-chain.ts` | 4.5 四条降级路径 |
| `apps/hub/src/api/chat.ts` | `POST /api/chat` |
| `apps/hub/src/coordinator/run-chat-pipeline.ts` | pick → context → llm → validate → enqueue |

### POST /api/chat

```typescript
// Request
POST /api/chat
Headers: X-Local-Token, X-Trace-Id?, Content-Type: application/json
Body: { message: string }

// Response
{ say: string, play: Track[], reason: string, queue: QueueSnapshot }
```

### 降级链（fallback-chain.ts）

```text
1. LLM 超时/非法 JSON（重试 1 次后）→ pickCandidates 规则随机
2. play[].id 越界 → 丢弃 + 子集补位
3. getPlayUrl 失败 → skip + 池内补一首
4. 候选子集为空 → playlists.json 快照随机
```

### search 探索通道（可选 Phase 1 末）

```typescript
// ClaudioOutput.search → musicProvider.search → upsert pool → 加入 candidateIds
// 每轮 chat 最多 1 次 search；每日 ≤ 20 次
```

### Router 零 token 路径（在 chat 前）

```text
intent-router DIRECT → coordinator.handle(NEXT|PLAY) 不调 LLM
短句无 mood → pickCandidates + 规则选曲
```

### 验收

- [ ] `curl -X POST /api/chat -d '{"message":"来点爵士"}'` → 队列有可播歌
- [ ] mock LLM 返回非法 JSON → 仍兜底选曲
- [ ] mock id 越界 → 补位成功
- [ ] 四条降级集成测试通过

---

## Step 8 — Vue PWA 脚手架

### 创建文件

| 文件 | 职责 |
|------|------|
| `apps/pwa/package.json` | vue, pinia, vue-router, tailwind, vite-plugin-pwa |
| `apps/pwa/vite.config.ts` | proxy `/api`, `/stream`, `/health` → `:3000` |
| `apps/pwa/src/router/index.ts` | `/`, `/profile`, `/settings` |
| `apps/pwa/src/api/client.ts` | fetch 封装 + 自动带 token |
| `apps/pwa/src/App.vue` | `<RouterView />` |
| `apps/pwa/src/views/ProfileView.vue` | 空壳 |
| `apps/pwa/src/views/SettingsView.vue` | LOCAL_TOKEN 输入/保存 localStorage |

### api/client.ts

```typescript
const token = localStorage.getItem('claudio_token') ?? '';
fetch('/api/...', { headers: { 'X-Local-Token': token } })
```

### 验收

- [ ] `pnpm --filter pwa dev` → `localhost:5173` 三路由可访问
- [ ] Settings 可保存 token

---

## Step 9 — Player MVP（Phase 1 里程碑）

### 创建文件

| 文件 | 职责 |
|------|------|
| `apps/pwa/src/stores/player.ts` | nowPlaying, loading, error, fetchNow, next, chat |
| `apps/pwa/src/composables/useAudio.ts` | musicAudio + speechAudio 双 ref |
| `apps/pwa/src/composables/useMediaSession.ts` | metadata + action handlers |
| `apps/pwa/src/views/PlayerView.vue` | 布局：封面、歌名、控制、聊天 |
| `apps/pwa/src/components/StartButton.vue` | 用户手势解锁 autoplay |
| `apps/pwa/src/components/ChatInput.vue` | 发送 message |
| `apps/pwa/src/components/NowPlaying.vue` | 展示 + 进度 |

### usePlayerStore 核心 actions

```typescript
async function start()        // 用户点击 → unlock audio → fetchNow → play
async function next()         // POST /api/next
async function chat(msg)      // POST /api/chat → 更新 queue/now
function onAudioError()       // POST skip 或 notify hub（Phase 2 WS）
```

### MediaSession

```typescript
navigator.mediaSession.metadata = new MediaMetadata({ title, artist, artwork })
navigator.mediaSession.setActionHandler('nexttrack', () => next())
```

### 验收

- [ ] 点开始 → 播放 → 下一首 → 聊天换歌 全流程
- [ ] 锁屏/通知栏显示曲目信息
- [ ] iOS/Android 首次需手势（符合预期）
- [ ] **Phase 1 里程碑达成**

---

## Step 10 — 压缩 + 生产托管

### 创建文件

| 文件 | 职责 |
|------|------|
| `apps/hub/src/context/compress.ts` | `compressForLLM(raw, 6000)` |
| `apps/hub/package.json` | 加 `@fastify/static` |
| `apps/hub/src/index.ts` | 生产模式托管 `../pwa/dist` |
| 根 `package.json` | `"dev": "concurrently hub music-api pwa"` |

### Token 预算（6000）

| 段 | 占比 | 硬上限 |
|----|------|--------|
| 人设 | 15% | 800 字 |
| 语料 | 15% | 各 500 字 |
| 记忆 | 15% | 1 天 + Top20 |
| **候选池** | **35%** | **不压缩 id** |
| 环境 | 5% | 一行 |
| 对话 | 15% | 6 轮 |

### 验收

- [ ] 日志可见压缩后 token ≤ 6000
- [ ] 仅 `:3000` 可访问完整 PWA
- [ ] `pnpm dev` 三进程齐

---

## Phase 2：Step 11–15 代码清单（摘要）

### Step 11 — TTS

| 文件 | 要点 |
|------|------|
| `apps/hub/src/tts/fish-audio.ts` | Fish API → mp3 |
| `apps/hub/src/tts/cache.ts` | `cache/tts/{sha256(voice+text)}.mp3` |
| `apps/hub/src/api/tts-cache.ts` | `GET /cache/tts/:hash.mp3`，hash 校验 |
| coordinator | 状态 `speaking` → ducking music 20% → `playing` |
| Zod | `say.max(120)` |

### Step 12 — WebSocket

| 文件 | 要点 |
|------|------|
| `apps/hub/src/ws/stream.ts` | `@fastify/websocket`，鉴权 token |
| `apps/pwa/src/composables/useStream.ts` | 订阅事件，更新 store |
| 事件 | `NOW_PLAYING`, `QUEUE_UPDATED`, `SPEAKING_*`, `RESUME_REQUIRED`, `ERROR` |

### Step 13 — Scheduler

| 文件 | 要点 |
|------|------|
| `apps/hub/src/scheduler/cron.ts` | `0 4 * * *` 建池；`0 7 * * *` 晨间 |
| `apps/hub/src/api/plan.ts` | `GET /api/plan/today` |
| coordinator | `handle({ type: 'SCHEDULER', scene })` + dedupe |

### Step 14 — memory-tree

| 文件 | 要点 |
|------|------|
| `packages/memory-tree/src/daily-summary.ts` | play_log → `data/memory/daily/YYYY-MM-DD.md` |
| context/memory.ts | 优先读 daily |

### Step 15 — sync-worker

| 文件 | 要点 |
|------|------|
| `apps/hub/src/scheduler/sync-worker.ts` | 每 20min 增量 sync + OpenWeather |

---

## Phase 3：Step 16–20 代码清单（摘要）

| Step | 主要文件 | 要点 |
|------|----------|------|
| 16 | `llm-adapter/providers/{doubao,mimo}.ts`, `api/settings.ts`, `api/usage.ts` | 多模型 + 成本面板 |
| 17 | `llm-adapter/router.ts` | scene.chat / scheduler / router |
| 18 | `llm-adapter/cli.ts` | spawn 无 shell；默认关闭 |
| 19 | `packages/tools/{feishu,weather}.ts` | 脱敏 JSON 注入 context |
| 20 | `apps/hub/src/upnp/` | DLNA 外放（按需） |

---

## API 契约汇总

| 方法 | 路径 | Phase | 说明 |
|------|------|-------|------|
| GET | `/health` | 1 | 聚合状态 |
| GET | `/api/now` | 1 | 当前播放快照 |
| POST | `/api/next` | 1 | 下一首 |
| GET | `/api/stream?id=` | 1 | 302 音频 |
| POST | `/api/chat` | 1 | AI 选曲 |
| GET | `/api/playlists` | 1 | 读快照 |
| POST | `/api/playlists/sync` | 1 | 同步歌单+建池 |
| GET | `/cache/tts/:hash.mp3` | 2 | TTS 缓存 |
| WS | `/stream?token=` | 2 | 实时状态 |
| GET | `/api/plan/today` | 2 | 今日节目 |
| GET/PUT | `/api/settings/llm` | 3 | 模型配置 |
| GET | `/api/usage` | 3 | 成本统计 |
| GET | `/api/taste` | 3 | 品味语料 |

---

## 测试清单（按 Step）

| Step | 测试文件 | 覆盖 |
|------|----------|------|
| 1 | `music-provider/__tests__/*` | search, play-url 分支 |
| 3 | `hub/__tests__/coordinator.test.ts` | 并发 next |
| 4 | `track-pool/__tests__/*` | upsert, available, pickCandidates |
| 6 | `llm-adapter/__tests__/*` | normalizeMessages, validate id |
| 7 | `hub/__tests__/fallback.test.ts` | 四条降级 |
| 7 | `hub/__tests__/chat.integration.test.ts` | mock llm + mock music |
| 10 | `hub/__tests__/compress.test.ts` | token ≤ 6000，id 不丢 |
| 9 | `pwa/e2e/player.spec.ts`（可选） | 开始→播放→聊天 |

根脚本：

```json
"test": "pnpm -r test",
"test:p0": "pnpm --filter track-pool --filter llm-adapter --filter hub test"
```

---

## Phase 1 明确不做

- `PluginRegistry` / `Pipeline<T>` / `StateNotifier` 通用框架
- `packages/context-engine`、`packages/tts-engine` 独立包（逻辑放 hub 内）
- Spotify provider
- Codex CLI（`LLM_MODE` 固定 `api`）
- UPnP / 飞书 / 多模型（Phase 3）

---

## 启动命令速查

```bash
# 初次
pnpm install
cp .env.example .env          # 填 LLM_API_KEY
docker compose up -d          # music-api

# 开发
pnpm dev                      # hub + pwa + music-api

# 单测
pnpm test:p0

# 生产
pnpm --filter pwa build
pnpm --filter hub start       # 托管 pwa/dist，仅 :3000
```

---

## 第一步行动

对 Agent 说：**「从 Step 0 开始执行」** — 按本清单自上而下创建文件，每 Step 完成后勾选验收项再进入下一步。
