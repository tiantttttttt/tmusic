# 个人 AI 音乐电台（Claudio）设计方案

> 文档版本：2026-05-29（合并方案审查 + 实现审查 + **双 Backend LLM：OpenAI Chat API + Cursor 对话式 Agent API**）
> 项目路径：`tmusic/`
> 架构参考：Claudio 施工图 + [OpenHuman](https://github.com/tinyhumansai/openhuman)

---

## 一、产品形态：这不是普通播放器，而是「会说话的电台」

**核心体验**：像真人 DJ 一样，在固定时段或你主动说话时，结合「你的品味语料 + 日程/天气 + 播放历史」生成口播（`say`）、过渡（`segue`）、选曲指令（`play[]`），再串成连续节目。

| 维度 | 设计 |
|------|------|
| 收听方式 | **PWA**（手机/桌面添加到主屏），单页三视图：Player / Profile / Settings |
| 运行形态 | **本地中枢**（Node.js Hub，`localhost:3000`）协调音乐、AI、TTS、状态；PWA 静态资源可同域或 `:8080` |
| 节目节奏 | **Scheduler** 驱动：晨间口播（07:00）、整点检查（Phase 2+）；**不含「早间新闻块」**（无 RSS/资讯源时易幻觉，见附录 C.5） |
| 交互 | 聊天式指令 + 简单音乐命令（下一首/播放某歌单）经 **Router** 分流 |
| 外放 | 可选 **UPnP/DLNA** 推到家庭音箱；默认浏览器 `<audio>` 播放 |

**「自动开播」的运行约束（重要）**：浏览器/手机 PWA 在无用户手势时无法自动出声（iOS/Android autoplay 策略）。因此定时节目的呈现分场景：

- **手机 PWA**：仅支持「**打开 App 后接续**」或「**推送提醒 → 用户点一下开始**」（已确认）；不追求锁屏后台自动出声。
- **Phase 1 范围**：**单端使用**（HTTP 轮询 `/api/now`）；多端实时一致从 **Step 12 WebSocket** 起（见 16.1）。
- **常驻设备**（桌面 / 树莓派 / 小主机接音箱）：可真正到点自动外放。
- **UPnP/DLNA**：需无人值守自动外放时走此通道。
- 配合 **MediaSession API**：锁屏/通知栏显示曲目信息与上一首/下一首控制。

```mermaid
flowchart TB
  subgraph ui [PWA_Player]
    Player[Player]
    Profile[Profile]
    Settings[Settings]
  end

  subgraph hub [LocalHub_Node]
    Router[router.js]
    Context[context.js]
    LLM[llm-adapter.js]
    Scheduler[scheduler.js]
    Queue[playback-queue.js]
    TTS[tts.js]
    State[(state.db)]
  end

  subgraph external [External]
    Taste[taste.md_playlists.json]
    Netease[Netease_Music]
    DomesticLLM[国产LLM_CLI_API]
    Fish[FishAudio_TTS]
    Feishu[Feishu_Calendar]
    Weather[OpenWeather]
    UPnP[UPnP_Speakers]
  end

  Player -->|HTTP_WS| Router
  Router -->|NL_intent| Context
  Context --> LLM
  LLM -->|JSON_say_play| Queue
  LLM --> TTS
  Queue --> Netease
  Context --> Taste
  Context --> State
  Scheduler --> Context
  Feishu --> Context
  Weather --> Context
  TTS --> Player
  Queue --> UPnP
```

---

## 二、网易云接入

### 已确认：方案 B（MVP 固定）

自建 [NeteaseCloudMusicApi](https://binaryify.github.io/NeteaseCloudMusicApi/)，Docker `localhost:3001`，仅 Hub 内网访问。

**歌单同步流程**（主数据在 SQLite `track_pool`，`playlists.json` 仅人类可读快照/备份）：

1. 二维码登录 → Cookie 持久化到 volume
2. `GET /user/playlist` → 选择你的歌单 ID
3. `GET /playlist/detail?id=` → upsert 进 `track_pool`，并可选导出 `data/playlists.json`
4. Scheduler / AI **只读 `track_pool`**；4.5 降级最后一档才读 `playlists.json`

**Hub 内统一 `MusicProvider` 接口**：

```ts
search(keyword) -> Track[]
getPlaylist(id) -> Track[]
getPlayUrl(trackId) -> { url, expireAt }
getLyric(trackId) -> string
```

Phase 2+ 可选：评估[官方开放平台](https://developer.music.163.com/st/developer/document?docId=4d1bd372f8b444ddb6bbde7197bea19f)替换非播放类接口。

---

## 三、前后端是否分离？

**是，逻辑与代码上前后端分离**；部署上支持「分端口开发」与「生产同域」两种形态。

| 维度 | 说明 |
|------|------|
| **代码** | `apps/pwa`（Vue 3）与 `apps/hub`（Node）独立工程、独立 `package.json`，共享类型在 `packages/shared` |
| **通信** | 仅通过 HTTP REST + WebSocket，**无 SSR** |
| **开发** | PWA `localhost:5173` + Hub `localhost:3000`；Vite proxy `/api`、`/stream` |
| **生产** | Hub 托管 `pwa/dist`（同域 `localhost:3000`，免 CORS） |

**结论**：**SPA + BFF（Hub 充当中枢）** 架构。

---

## 四、AI 大脑：双 Backend（OpenAI Chat API + Cursor 对话式 Agent API）+ Codex CLI

对上层暴露：`llm.complete(context) -> ClaudioOutput`（**Hub 不感知底层走哪条 API**）

| Backend | 对外 API 形态 | 调用方式 | 典型场景 | 延迟 |
|---------|---------------|----------|----------|------|
| **`chat`** | OpenAI 兼容 `POST /chat/completions` | `messages[]` → `choices[0].message.content` | 实时 `/api/chat`、playback、router | 低（1～5s） |
| **`cursor`** | Cursor **对话式 Agent API**（SDK 或 REST `/v1/agents`） | `prompt.text` / `agent.send()` → `run.result` | scheduler、编排、用户显式切换的 chat | 较高（5～60s+） |
| **`cli`**（Phase 3+） | Codex 子进程 stdout | `LLM_CLI_BIN=codex` | dev 复杂任务 | 不定 |

> **术语澄清（避免误解）**
>
> - **两种都是 API**，都可编程接入 Claudio；差异在 **HTTP/SDK 形态**，不是「能不能用」。
> - **`chat`**：第三方 OpenAI 兼容服务（DeepSeek / 豆包 / MiMo 等）。
> - **`cursor`**：Cursor 官方 [Cloud Agents API](https://cursor.com/cn/docs/cloud-agent/api/endpoints) / [@cursor/sdk](https://cursor.com/cn/docs/sdk/typescript)——**prompt 进、文本 result 出**，多轮用 `runs` / `Agent.resume()`，语义上就是对话 API；底层 Agent 运行时**可能**多步推理或调工具，但**不限于改代码**（可配 MCP/自定义工具做选曲编排）。
> - Cursor **未在公开文档中提供** `api.cursor.com/v1/chat/completions` 给第三方直接调用；若未来有，可复用 `openai-compatible.ts` 作为第三 backend。
> - **默认策略**：实时 DJ 走 `chat`（低延迟、`response_format: json_object`）；`cursor` 用于 scheduler / 编排 / Settings 显式切换——属**工程默认**，非能力限制。

### 4.1 结构化输出契约

```json
{
  "say": "口播文案，给 TTS（建议 ≤120 字，Hub 可 truncate）",
  "play": [{ "id": "候选池内的真实歌曲id", "reason": "选曲理由" }],
  "reason": "本轮节目逻辑",
  "segue": "切歌过渡语，可选",
  "search": "可选，探索新歌时 title artist，由 Hub 解析后入池"
}
```

> **长度约束**：`play` 建议 **3～8 首**（DJ 一段节目）；超出 Hub 截断并补位。`say` 过长则截断再送 TTS。

> **重要约束（防幻觉）**：`play[].id` **必须来自本轮注入 Context 的候选子集**（见 4.4 候选歌曲池）。LLM 不得自行生成 id。
> Hub 侧用 Zod 校验 `id ∈ 候选子集`，越界/解析失败 → 走 4.5 降级兜底（从子集规则选曲）。
> 「探索新歌」场景例外：LLM 可输出 `{ "search": "title artist" }`，由 Hub 调 `search` 解析成真实 id 并入池。

### 4.2 模型接入（双 Backend 兼容）

#### 4.2.0 两种 API 对照（集成时必读）

| 维度 | `chat` backend | `cursor` backend |
|------|----------------|------------------|
| 官方端点示例 | `https://api.deepseek.com/v1/chat/completions` | `https://api.cursor.com/v1/agents` + `/runs`；或 `@cursor/sdk` |
| 输入 | `messages: [{role, content}]` | `prompt: { text }` 或 `agent.send(string)` |
| 输出 | `choices[0].message.content` | `run.result` / SSE `assistant` 事件 |
| 多轮 | Hub `messages` 表 + 每次组 context | `cursor.agent_id` + `Agent.resume` / `POST .../runs` |
| 结构化 JSON | `response_format: { type: 'json_object' }` | prompt 约束 + `extract-json` + 同一 Zod 链 |
| 工具/MCP | 无（单次补全） | 可选；DJ 热路径默认 `CURSOR_BLOCK_TOOLS=true` |
| 计费 | 各 provider 单价 | Cursor 用量池（与 IDE/Agent 同源） |

**Claudio 适配原则**：两条路径在 `llm-adapter` 汇合为同一 `complete()` → `ClaudioOutput`；**不是二选一**，由 `LLM_BACKEND` / scene 路由选择。

#### 4.2.1 Chat Backend（OpenAI 兼容，Phase 1 默认）

| Provider | 接入方式 | 备注 |
|----------|----------|------|
| **DeepSeek** | OpenAI 兼容 API | 实时 chat / playback 默认 |
| **豆包** | 火山引擎 Ark API | 需 endpoint_id |
| **MiMo** | 小米开放平台 | [文档](https://www.mimo-v2.com/zh/docs) |

#### 4.2.2 Cursor Backend（对话式 Agent API，Phase 3）

**定位**：Cursor 对外提供的可编程 **对话 API**（非 IDE 专属、非仅改代码）。典型调用：

```bash
# REST：创建 Agent + 首次 run（可无 repos）
curl -u "$CURSOR_API_KEY:" https://api.cursor.com/v1/agents \
  -H 'Content-Type: application/json' \
  -d '{"prompt":{"text":"..."},"model":{"id":"composer-2.5"}}'

# 后续多轮
curl -u "$CURSOR_API_KEY:" https://api.cursor.com/v1/agents/{id}/runs \
  -d '{"prompt":{"text":"..."}}'
```

```typescript
// SDK：与 REST 等价，本地或云端 runtime
const agent = await Agent.create({ apiKey, model: { id: "composer-2.5" }, local: { cwd } });
const run = await agent.send(buildCursorPrompt(messages));
const raw = (await run.wait()).result;
```

| 传输 | 包 / 端点 | 备注 |
|------|-----------|------|
| **SDK** | `@cursor/sdk` — `Agent.create` / `send` / `resume` | Hub 首选；需 Node ≥ 22.13 |
| **REST** | `POST /v1/agents`、`/runs`、`/runs/{id}/stream` | 无 SDK 或 CI/Cloud 场景 |
| **CLI**（可选） | `agent -p "..."` headless | 与设计 Step 18 Codex CLI **不同**；一般不放入 Hub 热路径 |

| 模型示例 | 来源 | 备注 |
|----------|------|------|
| `composer-2.5` | `GET /v1/models` | 启动时动态发现，勿硬编码 |
| `claude-4.6-sonnet-thinking` 等 | 同上 | 按账户权限 |

认证：`CURSOR_API_KEY`（[Dashboard → API Keys](https://cursor.com/dashboard/api) 或服务账户）。文档：[API 概览](https://cursor.com/docs/api.md)、[TypeScript SDK](https://cursor.com/cn/docs/sdk/typescript)、[Cloud Agents API](https://cursor.com/cn/docs/cloud-agent/api/endpoints)。

#### 4.2.3 Codex CLI（独立路径，Step 18）

| Provider | 接入方式 | 备注 |
|----------|----------|------|
| **Codex** | `LLM_MODE=cli` + `child_process` | 复杂编排；Scheduler **禁止** CLI |

```env
# --- 全局 ---
LLM_BACKEND=chat                 # chat | cursor（cli 见 LLM_MODE）
LLM_MODE=api                     # api | cli

# --- chat 路径 ---
LLM_PROVIDER=deepseek
LLM_MODEL=deepseek-chat
LLM_API_KEY=
LLM_BASE_URL=https://api.deepseek.com/v1

# --- cursor 路径 ---
CURSOR_API_KEY=
CURSOR_MODEL=composer-2.5
CURSOR_RUNTIME=local             # local | cloud
CURSOR_TRANSPORT=sdk             # sdk | rest
CURSOR_TIMEOUT_MS=90000
CURSOR_BLOCK_TOOLS=true          # 热路径禁止 shell/edit

# --- cli 路径（Step 18）---
LLM_CLI_BIN=codex
DEFAULT_LLM_PROVIDER=deepseek
```

**SQLite `prefs`（cursor 会话）**：`cursor.agent_id` 存 Local（`agent-*`）或 Cloud（`bc-*`）Agent ID，多轮通过 `Agent.resume()` 续聊。

### 4.3 Context 七段组装

1. System：`data/dj-persona.md`
2. User Corpus：`taste.md`、`routines.md`、`mood-rules.md`
3. Environment：时间、天气（Phase 2+）、飞书日程（Phase 3+）
4. Memory：`state.db` 的 **最近 messages（assistant/user）+ play_log 摘要** + `data/memory/`（Phase 2+）
5. **候选曲库（必含）**：本轮粗筛出的 **15～25 首**真实曲目（`id + name + artist`，可选短 tags），LLM 只能从此池选 → 见 4.4
6. User Input / Tool Results
7. Execution Trace

---

### 4.4 候选歌曲池（track_pool）—— 防幻觉的核心

LLM 不知道网易云真实 `songId`，因此采用「**每日建池 → 每次粗筛 → LLM 池内精选**」三段式。

```mermaid
flowchart LR
  subgraph daily [每日同步_scheduler]
    PL[歌单_收藏_每日推荐] --> Upsert[upsert_track_pool]
    Upsert --> Check[song_url_check_标记available]
    Check --> Tag[可选_打tags_流派情绪]
  end
  subgraph perReq [每次选曲]
    Pool[(track_pool)] --> Filter[本地粗筛_mood_时段_少播_available]
    Filter --> Subset[候选子集_15至25首]
    Subset --> Ctx[Context_第5段]
    Ctx --> LLM[LLM_池内精选]
    LLM --> Validate[校验_id属于子集]
    Validate -->|越界/失败| Fallback[规则兜底选曲]
  end
```

**A. 每日建池**（scheduler，建议凌晨低峰，如 `0 4 * * *`）：

1. 拉所有目标歌单 `playlist/detail` + 收藏 + `recommend/songs` 每日推荐
2. upsert 进 `track_pool`（去重）
3. 批量 `song/url` / `check/music` 标记 `available`（**分批限速**：如每批 50 首、间隔 200ms，防风控）

> **可play性说明（VIP 不等于全可播）**：自建 API 用你登录的 Cookie，账号是 VIP 且 Cookie 有效时，**普通 VIP 歌曲多数能拿到完整 URL，无需过滤**。需过滤/标记 `unavailable` 的是：
> - **灰色 / 下架 / 无版权**（谁都拿不到，与 VIP 无关）
> - **数字专辑 / 付费单曲**（需单独购买，不在 VIP 范围）
> - **高音质档失败**（`level=lossless/hires` 超出账号权限时降级或空）
>
> 判定：`song/url` 是否返回有效 `url`（`url` 为空 / `fee` 标记付费未购 → 不可播）。建池时给每首记录 `available` 与 `fee`，粗筛只取 `available=true`。
4. 可选：对新增曲目离线打 `tags`（流派/语言/年代/情绪），供粗筛与 DJ 选曲

**B. 每次选曲粗筛**（`context.ts`，避免全池进 prompt 爆 token）：

- 条件：`available = true` + 匹配当前 mood/时段 + 最近少播（降低重复）
- 取 **15～25 首** → 注入 Context 第 5 段（仅 `id | name | artist` 一行一首）
- **冷启动**：首次 `/api/chat` 或 Settings 打开时，若池空则 **on-demand `syncTrackPool()`**，不能只等凌晨 cron

**C. LLM 池内精选 + 校验**：

- LLM 输出的 `id` 必须 ∈ 子集；Hub 校验越界则丢弃并补位
- 「探索新歌」走 `search` 出池通道（见 4.1）

**优点**：根除幻觉、天然过滤不可播、可离线丰富标签、降低实时 API 压力。
**注意**：纯池会偏向「老歌循环」，靠每日推荐 + search 探索通道保持新鲜感。

---

### 4.5 降级与兜底

| 触发 | 兜底动作 |
|------|----------|
| LLM 超时 / 非法 JSON（重试 1 次仍失败） | 规则从候选子集随机/按 mood 选曲，电台不哑 |
| **`cursor` backend 失败/超时**（可配置） | 自动 fallback 到 **`chat` backend** 再试 1 次 → 仍失败走规则 |
| `play[].id` 越界（不在子集） | 丢弃该项，从子集补位 |
| 选中曲目 `song/url` 失败/不可播 | 自动跳过 + 池内补一首 |
| 候选子集为空（池未建/全不可播） | 回退到 `playlists.json` 快照随机 |

---

### 4.6 双 Backend LLM 架构（OpenAI Chat + Cursor 对话 API 并存）

```mermaid
flowchart TB
  subgraph Hub["apps/hub"]
    Coord[playback-coordinator]
    Runner[llm/runner.ts]
  end

  subgraph Adapter["packages/llm-adapter"]
    Router[complete.ts]
    Chat["chat: openai-compatible"]
    CursorSDK["cursor: @cursor/sdk"]
    CursorREST["cursor: REST /v1/agents"]
    Parse[validate-output.ts]
  end

  Coord --> Runner
  Runner --> Router
  Router -->|LLM_BACKEND=chat| Chat
  Router -->|LLM_BACKEND=cursor| CursorSDK
  Router -->|CURSOR_TRANSPORT=rest| CursorREST
  Chat --> Parse
  CursorSDK --> Parse
  CursorREST --> Parse
```

**统一契约（两种 API 在 adapter 层对齐）：**

```typescript
complete(config, messages) → { raw, promptTokens, completionTokens, backend, runId?, agentId? }
parseClaudioOutput(raw) → ClaudioOutput
validatePlayIds(parsed, candidateIds)
```

**Cursor 路径（对话式 API，非 OpenAI chat/completions）：**

1. `assembleRaw()` 产出 `ChatMessage[]`（与 chat **相同 context 组装**）
2. `buildCursorPrompt(messages)` → Agent 的 `prompt.text`（含 JSON 约束、候选池 block）
3. `Agent.create` / `Agent.resume`（local 默认；cloud 可无 `repos`）
4. `agent.send(prompt)` → `run.wait()` → **`result` 字符串**（等价于 chat 的 assistant content）
5. `extractJson(result)` → 与 chat 共用 Zod + 白名单校验

**场景路由默认（Step 17）—— 可 prefs 覆盖，非硬限制：**

| scene | 默认 backend | 说明 |
|-------|--------------|------|
| `chat` | `chat` | 低延迟；用户可在 Settings 改为 `cursor` |
| `playback` | `chat` | 同上 |
| `scheduler` | `cursor` | 可接受较高延迟；亦可用 `chat` |
| `dev` | `cursor` | 可接 MCP/自定义工具（如 `search_tracks`） |

优先级：`prefs.llm.scene.{scene}` > `prefs.llm.backend` > 环境变量 > 默认 `chat`。

**工程取舍（非「不能用 cursor」）：**

| 考量 | 倾向 chat | 倾向 cursor |
|------|-----------|-------------|
| 延迟 | ✅ | |
| `json_object` 原生 | ✅ | |
| Cursor 模型 / 用量池 | | ✅ |
| MCP / 自定义工具编排 | | ✅ |
| 多轮 Agent 会话 | | ✅（`agent_id` 持久化） |

**包结构（Phase 3 目标）：**

```
packages/llm-adapter/src/
├── types.ts
├── complete.ts                    # 按 LLM_BACKEND 路由
├── normalize-messages.ts
├── validate-output.ts
├── router/resolve-config.ts
└── providers/
    ├── chat/openai-compatible.ts  # 自 deepseek.ts 泛化
    └── cursor/
        ├── prompt-from-messages.ts
        ├── extract-json.ts
        ├── session-store.ts       # Hub 注入 SQLite prefs
        ├── sdk-provider.ts
        └── rest-provider.ts
```

**热路径约束（可选，`CURSOR_BLOCK_TOOLS=true`）：**

- 当 scene 走 cursor 且需纯文本 JSON 时：sandbox + `.cursor/hooks.json` 拒绝 Shell/Edit/Write
- 编排场景可关闭 block，启用 MCP/自定义工具

**用量埋点（`usage_log` 扩展）：**

- 新增列：`backend`（`chat`|`cursor`）、`run_id`、`agent_id`
- chat：沿用 `prompt_tokens` / `completion_tokens`
- cursor：从 `turn-ended.usage` 或 `GET /v1/agents/{id}/usage` 写入

**Settings API（Step 16）：**

- `GET/PUT /api/settings/llm`：切换 backend、model；切 cursor 时可清空 `agent_id` 重建会话
- `GET /api/usage`：按 backend + provider 聚合

**风险与对策：**

| 风险 | 对策 |
|------|------|
| 混淆两种 API 形态 | 文档与代码统一命名：`chat`=OpenAI completions，`cursor`=Agent prompt/result（§4.2.0） |
| Agent 误调工具 | sandbox + hooks；纯 JSON 场景 `CURSOR_BLOCK_TOOLS` |
| JSON 不稳定 | 强约束 prompt + `extract-json` + 重试 + chat fallback |
| 延迟高 | **默认** chat；scheduler 默认 cursor；用户可 override |
| Node 22.13 | cursor SDK 为 optional peer；REST 不依赖 SDK |
| `agent_busy` | 单 Agent 串行；或 chat fallback |
| 成本 | scene 路由 + usage 面板 + scheduler 限频 |

**实施 PR 切分：**

1. PR1：`llm-adapter` 抽象 + openai-compatible 迁移（无行为变化）
2. PR2：Cursor SDK local + session store + hooks
3. PR3：REST fallback + cursor→chat 降级链
4. PR4：Settings API + PWA + scene 路由

---

## 五、后端模块（Local Brain）

```text
tmusic/
├── apps/hub/              # Fastify + WS
├── apps/pwa/              # Vite + Vue 3 PWA
├── packages/
│   ├── music-provider/
│   ├── track-pool/         # 候选歌曲池：建池/可播性/粗筛
│   ├── llm-adapter/
│   ├── memory-tree/
│   ├── context-compress/
│   ├── tools/
│   └── shared/
├── services/music-api/    # Docker :3001
├── data/                  # 语料 + memory/
├── cache/tts/
└── data/state.db
```

| 模块 | 职责 |
|------|------|
| `router.js` | 音乐命令 vs 自然语言 |
| `context.js` + `context-compress.js` | Prompt 组装与压缩 |
| `llm-adapter.js` + `llm-router.js` | 双 Backend（chat + cursor）+ 多模型 + scene 路由 |
| `scheduler.js` + `sync-worker.js` | 定时节目 + 每日建池 + 20min 增量同步 |
| `pool.js` | 候选歌曲池 upsert / 可播性标记 / 粗筛 |
| `tts.js` | Fish Audio + 本地缓存 |
| `playback-queue.js` | say → play[] 队列 |
| `state.db` | SQLite 状态与日志 |

**`state.db` 主要表**：

```text
track_pool(song_id PK, name, artists, album, source, playlist_ids,
           tags, available, duration_ms,
           play_count, skip_count, last_played_at, added_at, refreshed_at)
play_log(id, song_id, played_at, trigger, skipped)  -- **仅在「确认开始播放」时写入**，非入队时
messages(id, role, content, created_at)
usage_log(id, provider, scene, prompt_tokens, completion_tokens, tts_chars, cost_est, created_at)
prefs(key, value)   -- 默认歌单ID列表、LLM scene 配置等
now_playing         -- 以 Hub 内存为准，DB 仅持久化快照
```

**播放状态：单一真相源（single source of truth）**

- **Hub 内存为权威**：当前曲目、队列、播放/口播状态都由 Hub 持有；`state.db` 只持久化日志与重启恢复快照。
- **Hub 重启策略**：重启后**清空内存队列**，从 `now_playing` 快照或 idle 恢复；不假设 7×24 无缝续播（个人项目可接受）。
- **PWA 是受控端**：前端不自行决定「下一首」，所有切歌/入队请求发给 Hub；Phase 1 单端 HTTP 轮询，Phase 2 起 **`WS /stream` 广播**。
- **多端一致**：手机 + 桌面同时打开时，看到同一播放状态；任一端操作经 Hub 广播同步，避免各播各的。
- 本地 `<audio>` 仅按 Hub 下发的 `now_playing` 播放，进度可本地维护但「该播什么」以 Hub 为准。

---

## 六、前端 PWA 与 API 契约

**技术栈**：Vite + Vue 3 + TypeScript + Pinia + Vue Router + Tailwind + vite-plugin-pwa

- `POST /api/chat`
- `GET /api/now` | `GET /api/next`
- `GET /api/taste` | `GET /api/plan/today`
- `GET /api/playlists` | `POST /api/playlists/sync`
- `WS /stream`

---

## 七、外部集成

| 服务 | 用途 |
|------|------|
| Fish Audio | TTS 口播 |
| 飞书 | 日程（脱敏注入） |
| OpenWeather | 天气口播 |
| UPnP | Phase 3 外放音箱 |

---

## 八、部署

Docker Compose：`hub:3000` + `music-api:3001`；开发三进程 `pnpm dev`（**须含 music-api**，见 Step 0）；生产 Hub 同域托管 PWA。

**手机 PWA 访问 Hub**（`localhost` 仅本机浏览器有效）：

- Hub 监听 `0.0.0.0:3000`，手机用 **局域网 IP** 或 **Tailscale** 访问
- iOS 安装 PWA 通常需 **HTTPS**（内网可用 mkcert）
- PWA 的 `VITE_HUB_ORIGIN` / API base 指向 Hub 实际地址，不能写死 `localhost`（除非仅桌面本机听）

---

## 九、技术栈总览

| 层级 | 选型 |
|------|------|
| 后端 | Node 20 + Fastify + better-sqlite3 |
| 前端 | Vue 3 PWA |
| 音乐 | NeteaseCloudMusicApi Docker |
| LLM | **chat**：DeepSeek / 豆包 / MiMo（OpenAI 兼容）+ **cursor**：Cursor 对话式 Agent API（SDK/REST）+ Codex CLI |
| TTS | Fish Audio |

---

## 十、安全与合规

- 密钥仅存本机 `.env`，不进 Git；仓库须提供 **`.env.example`**
- music-api 不暴露公网
- Hub `X-Local-Token` 防局域网误访问
- **`/api/stream` 鉴权**：优先 **Cookie/Session 或短时 signed URL**；**禁止**把长期 `LOCAL_TOKEN` 放在 query（会进浏览器历史/日志）。若 `<audio>` 无法带 Header，用 **Hub 签发 5 分钟 stream ticket**（`/api/stream?id=&ticket=`），而非永久 token

---

## 十一、分阶段实施

### Phase 1 — 能听（2～3 周）

- Docker music-api + hub + Vue PWA
- 歌单同步 + DeepSeek API + 播放队列

### Phase 2 — 像电台（2 周）

- Scheduler + Fish TTS + context-compress + Memory Tree Lite + WS

### Phase 3 — 更聪明

- 飞书 + sync-worker + **双 Backend llm-adapter（chat + cursor）** + llm-router + Codex CLI + UPnP + 可选 agentmemory

---

## 十二、关键决策摘要

- 网易云：**方案 B**，`:3001` 内网
- 前端：**Vue 3**，与 Hub **代码分离**
- AI：**chat**（DeepSeek / 豆包 / MiMo，OpenAI 兼容 API）+ **cursor**（Cursor 对话式 Agent API：SDK/REST）+ **Codex CLI**
- **LLM 双 Backend**：两种 API 并存；默认实时走 chat、scheduler 走 cursor；**均可通过 Settings 切换**；失败 cursor→chat→规则（4.5 / 4.6）
- **选曲防幻觉**：每日建 `track_pool` → 注入 **15～25 首** → LLM 池内精选 + id 校验 + 降级（4.4 / 4.5）
- **Phase 1 边界**：单端可听；WS/多端从 Step 12；第五节结构优先于第十八节
- **播放审计**：`play_log` 仅在确认播放时写入（附录 B.8 / D.2）
- 借鉴 OpenHuman：Memory Tree Lite、TokenJuice 压缩、auto-fetch、model routing

---

## 十三、借鉴 OpenHuman

| 采纳 | 不照搬 |
|------|--------|
| `data/memory/` Markdown 记忆库 | Tauri 桌面壳 |
| `context-compress.js` | 118+ OAuth |
| `sync-worker` 20min | Neocortex Rust 引擎 |
| `llm-router.js` 按场景选模型 | GPL 代码直接复制 |
| typed tools（netease/feishu/weather） | 吉祥物 / Meet |

---

## 十四、成本预算（估算）

### 14.1 用 AI 辅助开发（一次性）

| 阶段 | 预估 Token | 约合费用 |
|------|------------|----------|
| Phase 1 | 300万～800万 | ¥100～400 |
| Phase 2 | +200万～500万 | +¥70～250 |
| Phase 3 | +200万～600万 | +¥70～300 |
| **合计** | **700万～2000万** | **¥250～1000**（或含 Cursor 订阅） |

### 14.2 电台运行（每月，已做 context 压缩）

假设单次 LLM：**5k～8k input + 0.5k output**（`budgetTokens≈6000`）

| 档位 | 每天调用 | 每月 LLM | 每月 TTS | 合计 |
|------|----------|----------|----------|------|
| 轻度 | 5～10 次 | < ¥2 | ¥5～20 | **¥10～25** |
| 中度 | 15～25 次 | ¥5～15 | ¥20～50 | **¥30～70** |
| 重度 | 40～60 次 | ¥20～40 | ¥50～150 | **¥80～200** |

| 服务 | 费用 |
|------|------|
| NeteaseCloudMusicApi 自建 | ¥0 |
| 飞书 / OpenWeather 免费档 | ¥0 |

**控制成本关键**：

1. 必做 `context-compress`（否则 LLM 可能 3～5 倍）
2. TTS 对相同 `say` 做 hash 缓存
3. 路由/简单命令不走大模型
4. 实时 chat 默认 **chat backend**；Scheduler 可走 **cursor backend**（仍禁止 Codex CLI）

---

## 十五、实施 Todo（清单）

- [ ] Step 0～10：Phase 1 能听（见第十六节；**附录 D P0/P1 为当前实现缺口**）
- [ ] Step 11～15：Phase 2 像电台
- [ ] Step 16～20：Phase 3 更聪明

---

## 十六、代码落地步骤（按顺序执行）

> 原则：**先跑通一条竖切链路，再叠模块**。每步有「完成标准」，避免一次写完全部。
> 依赖关系：后序步骤依赖前序打勾项。

### 16.0 总览

```mermaid
flowchart LR
  S0[Step0_脚手架] --> S1[Step1_音乐能播]
  S1 --> S2[Step2_Hub骨架]
  S2 --> S3[Step3_队列与Router]
  S3 --> S4[Step4_建池与同步]
  S4 --> S5[Step5_Context]
  S5 --> S6[Step6_LLM]
  S6 --> S7[Step7_api_chat]
  S7 --> S8[Step8_Vue壳]
  S8 --> S9[Step9_Player_MVP]
  S9 --> S10[Step10_压缩与托管]
  S10 --> P2[Step11至15_Phase2]
  P2 --> P3[Step16至20_Phase3]
```

| 阶段 | 目标 | 步骤 |
|------|------|------|
| **Phase 1** | 打开页面 → 聊天选曲 → 能播放（**单端**，无 WS） | Step 0～10 |
| **Phase 2** | 口播 + 定时节目 + 实时状态 | Step 11～15 |
| **Phase 3** | 双 Backend LLM（chat+cursor）/ 记忆树 / 外部日程 | Step 16～20 |

### 16.1 执行顺序一览表

| 顺序 | 模块 | 依赖 | 产出 |
|------|------|------|------|
| 0 | monorepo + shared | — | `pnpm install` 成功 |
| 1 | music-api + music-provider | 0 | 能拿播放 URL |
| 2 | hub + sqlite（含 track_pool 表） | 0 | `/health` |
| 3 | queue + router + stream | 1, 2 | 能切歌播放 |
| 4 | **歌单同步 + 建 track_pool** | 1, 2 | 候选池有真实曲目 |
| 5 | context（raw）+ 候选子集粗筛 | 2, 4 | 可组装含候选池的 prompt |
| 6 | llm-adapter chat（DeepSeek）+ id 校验 | 0 | 合法 JSON 且 id 属于池 |
| 7 | POST /api/chat + 4.5 降级兜底 | 3, 5, 6 | AI 池内选曲入队 |
| 8 | Vue PWA 壳 | 0 | `:5173` 页面 |
| 9 | Player UI | 3, 7, 8 | **Phase 1 MVP** |
| 10 | context-compress + 静态托管 | 5, 7 | 省 token、单端口生产；Step 5 起已有最小压缩 |
| 11 | TTS | 6, 3 | 口播 mp3 |
| 12 | WebSocket | 9, 11 | 实时 UI |
| 13 | scheduler | 6, 4 | 定时节目 |
| 14 | memory-tree | 2, 13 | 日摘要 md |
| 15 | sync-worker | 7, 14 | 背景同步 |
| 16～20 | 双 Backend LLM / 飞书 / UPnP | 以上 | 完整版 |

### 16.2 单人周节奏建议

| 周 | 完成到 |
|----|--------|
| 第 1 周 | Step 0～3（命令行能播歌） |
| 第 2 周 | Step 4～7（AI 选曲 + 歌单） |
| 第 3 周 | Step 8～10（**Phase 1 页面可听**） |
| 第 4 周 | Step 11～13（口播 + 定时） |
| 第 5 周 | Step 14～15 + 按需 16～20 |

---

### Phase 1：能听（Step 0～10）

#### Step 0 — monorepo 脚手架（第 1 天）

**任务**

- 初始化 `pnpm-workspace`：`apps/hub`、`apps/pwa`、`packages/shared`
- 根目录：`package.json`、`pnpm-workspace.yaml`、`.gitignore`、**`.env.example`（必填）**
- 根 `pnpm dev`：**hub + pwa + music-api**（docker compose 或文档说明先 `docker compose up music-api`）
- `packages/shared`：`ClaudioOutput`、`Track`、`Playlist` 类型 + Zod Schema
- `data/` 种子：`dj-persona.md`、`taste.md`、`routines.md`、`mood-rules.md`、`playlists.json`（`[]`）
- `docker-compose.yml` 占位（先只写 `music-api`）

**完成标准**

- [ ] `pnpm install` 成功
- [ ] `packages/shared` 可被 hub / pwa 引用

---

#### Step 1 — 网易云 Docker + MusicProvider（第 1～2 天）

**任务**

- `docker-compose.yml` 拉起 NeteaseCloudMusicApi，`3001:3000`，Cookie volume
- `packages/music-provider`：`search`、`getPlaylist`、`getPlayUrl`、`getLyric`（歌词可后补）
- 环境变量：`MUSIC_API_BASE=http://127.0.0.1:3001`
- **登录态管理**：启动/同步前调 `login/status` 检测；失效时不静默失败，置 `prefs.netease_login=expired` 并通过 `GET /api/now` 状态 / Settings 提示「重新扫码」

**完成标准**

- [ ] `localhost:3001` 能搜歌、拿播放 URL
- [ ] 二维码登录一次，Cookie 重启后仍有效
- [ ] Cookie 失效时 Settings 出现「重新扫码」提示，而非报错崩溃

---

#### Step 2 — Hub 最小骨架 + SQLite（第 2 天）

**任务**

- `apps/hub`：Fastify + TypeScript
- 表：`messages`、`play_log`、`prefs`、`now_playing`
- 路由：`GET /health`、`GET /api/now`（可先 mock）
- pino 日志；`X-Local-Token` 中间件占位

**完成标准**

- [ ] `pnpm --filter hub dev` → `curl localhost:3000/health` 返回 ok

---

#### Step 3 — 播放队列 + 音乐命令 Router（第 3 天）

**任务**

- `playback-queue.ts`：入队、下一首、当前状态
- `router.ts`：正则 `下一首|暂停|播放` → 直连 MusicProvider（不调 LLM）
- `GET /api/now`、`POST /api/next`
- **音频获取策略（优先 302，避免全量代理）**：
  - 默认 `GET /api/stream?id=` 解析最新直链后 **302 重定向** 到网易云 URL（`<audio>` 标签播放通常不受 CORS 限制，省 Hub 带宽）
  - 仅当遇到跨域/防盗链时才回退为 Hub 代理，并 **透传 `Range` 请求头**（支持拖动进度）
  - URL 有时效，每次 `/api/stream` 实时解析，不缓存过期直链

**完成标准**

- [ ] `POST /api/next` 能换歌
- [ ] 测试页 `<audio src="/api/stream?id=...">` 能播
- [ ] 能拖动播放进度（Range 生效或直链支持）

---

#### Step 4 — 歌单同步 + 建候选池 track_pool（第 3～4 天）

**任务**

- `GET /api/playlists` 读快照；`POST /api/playlists/sync`：`user/playlist` + `playlist/detail`
- `packages/track-pool`：upsert 进 `track_pool`，批量 `song/url`/`check` 标记 `available`（**分批限速**）
- **冷启动**：池空时 `POST /api/playlists/sync` 或 chat 前自动触发 on-demand sync
- `prefs` 或 env 存默认歌单 ID 列表
- 提供 `pickCandidates(mood, time, n)` 粗筛接口，默认 **n=20**

**完成标准**

- [ ] sync 后 `track_pool` 含真实曲目（id、name、artist、available）
- [ ] `pickCandidates` 能返回 **15～25 首**可播子集
- [ ] 新装当天下午未跑过 cron，首次 chat 仍能 sync 后选曲

---

#### Step 5 — Context 组装 + 候选子集注入（第 4 天）

**任务**

- `context.ts`：`assembleRaw(trigger, userInput)`
- 读 `data/*.md`、`play_log` 最近 N 条 + **`messages` 最近若干条（Memory 段）**
- 第 5 段注入 `pickCandidates(..., limit=20)` 的真实候选子集
- **最小压缩**：候选块仅 `id|name|artist` 一行一首；Environment 仅「当前时间」
- 实现七段中的 1、2、4、5、6

**完成标准**

- [ ] debug 输出含人设 + **候选曲库（真实 id）** + 最近播放

---

#### Step 6 — LLM 适配层 + id 校验（先 DeepSeek / chat backend）（第 4～5 天）

> Phase 3 Step 16 在此之上扩展 **cursor backend**（Cursor SDK/REST），不改变本步 chat 契约。

**任务**

- `packages/llm-adapter`：`complete(messages) -> string`，DeepSeek OpenAI 兼容
- `normalizeMessages()`：七段 Context 合并为**一条** system，避免 `messages[1].role=system` 导致 400（见附录 B.6）
- `llm-runner.ts`：Zod 解析 `ClaudioOutput`，失败重试 1 次，写 `messages` 表
- **校验 `play[].id ∈ 候选子集`**，越界丢弃
- **成本埋点**：每次调用写 `usage_log`（provider、scene、prompt/completion tokens、cost_est）；token 估算用 tokenizer（如 `gpt-tokenizer`），不要按字符数

**完成标准**

- [ ] 脚本调用得到合法 `{ say, play, reason, segue }`，且 id 均属候选池
- [ ] 多条 system 片段经 `normalizeMessages` 合并后，DeepSeek/豆包等 API 不报 400
- [ ] 每次调用在 `usage_log` 留下 token 与成本估算记录

---

#### Step 7 — 打通 POST /api/chat + 降级兜底（第 5 天）

**任务**

- NL → context（含候选池）→ llm → 校验 → `playback-queue.enqueue(play[])`
- 实现 4.5 降级：LLM 失败/id 越界/不可播 → 规则从子集补位
- **`POST /api/chat` 服务端校验**：`ChatRequestSchema`（message 类型、最大长度）
- **`play_log` / `recordPlay()`**：仅在 PWA 上报 **`POST /api/playback-started`**（或 `handleNext` 真正成为当前曲）时写入，**禁止在入队时写**
- Phase 1：`say` 只写日志，暂不播 TTS

**完成标准**

- [ ] `{"message":"来点爵士"}` → 队列有可播歌，`/api/now` 有数据
- [ ] 模拟 LLM 返回非法 JSON 时仍能兜底选曲

---

#### Step 8 — Vue 3 PWA 脚手架（第 6～7 天）

**任务**

- Vite + Vue 3 + TS + Pinia + Vue Router + Tailwind
- `vite.config.ts` proxy → `:3000`
- 路由：`/` Player、`/profile`、`/settings`（后两者可先空壳）
- `api/client.ts` 封装 fetch

**完成标准**

- [ ] `pnpm --filter pwa dev` → `localhost:5173` 可访问

---

#### Step 9 — Player 页：能播、能切歌、能聊天（第 7～8 天）

**任务**

- **双音频轨**：`musicAudio` + `speechAudio`（**PlayerView 必须接入 `useAudio`**，不可只留 composable 未用）
- `GET /api/now`、`POST /api/next`、`POST /api/chat`
- **MediaSession**：`play` / `pause` / `previoustrack` / `nexttrack` 全覆盖
- 首次播放需用户手势（点「开始」解锁 autoplay）
- Phase 1 **单端**：HTTP 轮询即可；不依赖 WS

**完成标准**

- [ ] 播放 → 下一首 → 一句话换歌
- [ ] 锁屏/通知栏显示曲目并能 play/pause/上一首/下一首
- [ ] **Phase 1 里程碑：页面可听（单端）**

---

#### Step 10 — Context 压缩 + 生产托管（第 8～9 天）

**任务**

- `packages/context-compress`：`compressForLLM(raw, 6000)`（Step 5 已有最小压缩，此处完善 play_log rollup 等）
- play_log rollup；候选池字段进一步截断
- Hub `@fastify/static` 托管 `pwa/dist`
- 根脚本 `pnpm dev` 并发 hub + music-api + pwa

**完成标准**

- [ ] prompt 体积可控（日志可见）
- [ ] 仅开 `:3000` 可使用完整 PWA

---

### Phase 2：像电台（Step 11～15）

#### Step 11 — TTS 管道（第 10～11 天）

**任务**

- `tts.ts`：Fish Audio → `cache/tts/{hash}.mp3`（相同 `say` 文本 hash 复用，省费用）
- `GET /cache/tts/:id.mp3`
- 队列状态机：`Speaking` → `Playing`
- **双轨衔接 + ducking**（像真电台）：口播走 `speechAudio`，播报时 `musicAudio` 音量渐弱（如降到 20%）而非硬切；口播结束音乐渐回，可做轻微叠化（crossfade）

**完成标准**

- [ ] 有 `say` 时先口播再音乐
- [ ] 口播期间背景音乐自动压低、说完恢复（非生硬切断）
- [ ] 重复口播命中缓存，不重复请求 Fish Audio

---

#### Step 12 — WebSocket（第 11～12 天）

**任务**

- `WS /stream`：`now_playing`、`speaking_start/end`、`queue_updated`
- PWA 订阅 WS，自动更新 Player

**完成标准**

- [ ] 切歌无需刷新页面

---

#### Step 13 — Scheduler（第 12～13 天）

**任务**

- cron：**每日建池 `0 4 * * *`**、晨间口播 `0 7 * * *` 等（可配置）
- **Scheduler 走 LLM API**（`LLM_BACKEND=cursor` 或 `chat` 均可；**禁止 Codex CLI**，避免无头环境失败）
- 触发链路与 chat 相同，`trigger=scheduler`
- `GET /api/plan/today`
- 注意：手机 PWA 无用户手势无法自动出声，自动开播需常驻设备或 UPnP 外放

**完成标准**

- [ ] 凌晨自动刷新候选池
- [ ] 到点自动生成节目并入队（常驻设备可自动出声）

---

#### Step 14 — Memory Tree Lite（第 13～14 天）

**任务**

- `packages/memory-tree`：play_log → `data/memory/daily/YYYY-MM-DD.md`
- **默认规则统计**（不用 LLM）：时段分布、风格/tag、跳过率、Top 曲目；可选 Phase 3 用 LLM 润色摘要
- Context 优先读 daily 摘要

**完成标准**

- [ ] 晨间 prompt 含「昨天听了什么」

---

#### Step 15 — sync-worker（第 14 天）

**任务**

- 每 20 分钟：track_pool 增量同步（新增/变更歌单）+ OpenWeather → `data/memory/sources/weather.md`
- 与 Step 13 每日全量建池互补（20min 做增量，凌晨做全量 + 可播性复检）
- 飞书放 Phase 3

**完成标准**

- [ ] 不打开 App，候选池与本地语料仍更新

---

### Phase 3：更聪明（Step 16～20）

#### Step 16 — 双 Backend llm-adapter + 多模型 + 成本面板

**Phase A — 适配层抽象（无行为变化）**

- [ ] `packages/llm-adapter`：`types.ts` + `complete.ts` 按 `LLM_BACKEND` 路由
- [ ] `deepseek.ts` → `providers/chat/openai-compatible.ts` 泛化
- [ ] `runner.ts` 改调统一 `complete()`；现有测试全绿

**Phase B — Cursor SDK Local**

- [ ] 依赖 `@cursor/sdk`（Hub `engines` ≥ 22.13 或 optional peer）
- [ ] `providers/cursor/`：`prompt-from-messages`、`extract-json`、`sdk-provider`
- [ ] `apps/hub/src/llm/cursor-session-store.ts`：`prefs.cursor.agent_id`
- [ ] `.cursor/hooks.json`：DJ 热路径 deny Shell/Edit/Write（`CURSOR_BLOCK_TOOLS`）
- [ ] migration `002_llm_usage.sql`：`usage_log.backend`、`run_id`、`agent_id`

**Phase C — Cursor REST fallback**

- [ ] `rest-provider.ts`：`POST /v1/agents` → run → poll/stream
- [ ] `CURSOR_TRANSPORT=sdk` 失败可切 `rest`

**Phase D — Settings + 用量**

- [ ] 豆包 Ark、MiMo provider（chat backend）
- [ ] `GET/PUT /api/settings/llm`：切换 backend/model；重置 cursor 会话
- [ ] `GET /api/usage`：按 backend + provider 聚合；PWA Settings 最小 UI

**完成标准**

- [ ] `LLM_BACKEND=chat` 与现网行为一致
- [ ] `LLM_BACKEND=cursor` + 有效 `CURSOR_API_KEY` 可产出合法 `ClaudioOutput`
- [ ] `usage_log` 区分 `backend=chat|cursor`

#### Step 17 — llm-router 按场景路由

- [ ] `resolveLlmConfig(appConfig, db, scene)`（见 4.6 默认表）
- [ ] `scene.chat` / `scene.playback` → **chat**；`scene.scheduler` → **cursor**（可 prefs 覆盖）
- [ ] **降级链**：cursor 失败/超时 → chat 再试 1 次（`prefs.llm.cursor_fallback_chat`，默认 true）→ 4.5 规则兜底
- [ ] 简单意图可走规则或小模型（router 不调 LLM）

#### Step 18 — Codex CLI 模式（独立于 Cursor SDK）

- [ ] `LLM_MODE=cli` + `child_process`（**不是** `@cursor/sdk`）
- [ ] 仅 `dev` 场景默认 CLI；Scheduler **硬编码** `LLM_MODE=api`

#### Step 19 — 飞书 + typed tools

- [ ] `packages/tools`：feishu、weather、netease
- [ ] tool 结果经 context-compress 进 Context
- [ ] （可选）Cursor **自定义工具** / MCP：`search_tracks`、`get_play_log` 接 Hub 内部 API

#### Step 20 — UPnP + 可选 agentmemory（按需）

- [ ] DLNA 外放音箱
- [ ] Cursor Agent 与 Hub 共享 `data/taste.md` 等语料（可选）

---

### 16.3 第一步立即行动

**从 Step 0 开始**：在 `tmusic/` 创建 monorepo、`packages/shared` 类型、`data/` 种子、`docker-compose` 占位。

确认开始实现时，对 Agent 说：**「从 Step 0 开始执行」**。

---

## 十七、测试与质量策略

不追求高覆盖率，只测「错了会让电台不可用」的关键逻辑。框架：**Vitest**（hub/packages）+ 可选 **Playwright**（PWA E2E）。

| 范围 | 测什么 | 优先级 |
|------|--------|--------|
| `music-provider` | mock 网易云响应：搜索、歌单、`song/url` 空/付费/可播分支 | P0 |
| `track-pool` | upsert 去重、`available` 标记、`pickCandidates` 粗筛规则 | P0 |
| `llm-runner` | Zod 解析合法/非法 JSON、`id ∈ 候选子集` 校验、重试 | P0 |
| `llm-adapter/cursor` | mock Agent `result` → `extract-json` → 合法 ClaudioOutput | P1 |
| `llm-router` | scene 默认 backend、cursor→chat fallback | P1 |
| 降级兜底（4.5） | LLM 失败 / id 越界 / 不可播 / 池空 四条路径都能补位 | P0 |
| **play_log 语义** | 入队不写、播放开始才写；SKIP 标 skipped | P0 |
| `context-compress` | 压缩后 token 在预算内、关键字段不丢、CJK 不乱 | P1 |
| `playback-queue` | say→play 状态机、跳过补位、重启恢复 | P1 |
| `POST /api/chat` 集成 | mock LLM + mock music → 队列有可播歌 | P1 |
| PWA E2E（可选） | 打开 → 点开始 → 聊天换歌 → 切歌 | P2 |

**约定**：

- LLM、网易云、Fish Audio 等外部调用在测试中 **全部 mock**，不打真实 API。
- 每个 `packages/*` 自带最小单测；`pnpm test` 根脚本聚合。
- 关键 bug 修复前先写复现测试（回归保护）。

---

## 十八、代码架构设计（详细）

> **定位**：Phase 2+ 演进目标与接口参考。**Phase 1 以第五节扁平结构为准**（`apps/hub/src` 内 router/context/coordinator/queue），避免过早拆 `context-engine` / `PluginRegistry` 导致无法竖切 MVP。

### 18.1 推荐目录结构

```
tmusic/
├── apps/
│   ├── hub/                    # Node.js 后端服务
│   │   ├── src/
│   │   │   ├── core/           # 核心业务逻辑
│   │   │   │   ├── engine/     # 调度引擎
│   │   │   │   ├── pipeline/   # 数据处理管道
│   │   │   │   └── state/      # 状态管理
│   │   │   ├── modules/        # 功能模块
│   │   │   │   ├── music/      # 音乐播放
│   │   │   │   ├── ai/         # AI DJ
│   │   │   │   ├── tts/        # 语音合成
│   │   │   │   └── scheduler/  # 定时任务
│   │   │   ├── api/            # HTTP/WS 路由
│   │   │   ├── plugins/        # 插件系统
│   │   │   └── utils/          # 工具函数
│   │   └── tests/
│   └── pwa/                    # Vue 3 前端
│       ├── src/
│       │   ├── views/          # 页面组件
│       │   ├── stores/         # Pinia 状态
│       │   ├── composables/    # 组合式函数
│       │   └── api/            # API 客户端
│       └── tests/
├── packages/
│   ├── shared/                 # 共享类型和工具
│   │   ├── types/              # TypeScript 类型
│   │   ├── schemas/            # Zod Schema
│   │   └── constants/          # 常量定义
│   ├── music-provider/         # 音乐源抽象层
│   │   ├── src/
│   │   │   ├── providers/      # 具体实现
│   │   │   │   ├── netease/    # 网易云
│   │   │   │   └── spotify/    # 未来扩展
│   │   │   ├── pool/           # 候选池管理
│   │   │   └── index.ts        # 统一接口
│   │   └── tests/
│   ├── llm-adapter/            # LLM 适配层（双 Backend）
│   │   ├── src/
│   │   │   ├── complete.ts     # chat | cursor 路由
│   │   │   ├── router/         # resolve-config、scene 路由
│   │   │   ├── providers/
│   │   │   │   ├── chat/       # openai-compatible（deepseek/豆包/mimo）
│   │   │   │   └── cursor/     # sdk-provider、rest-provider、extract-json
│   │   │   └── index.ts
│   │   └── tests/
│   ├── context-engine/         # Context 组装引擎
│   │   ├── src/
│   │   │   ├── segments/       # 七段组装器
│   │   │   ├── compress/       # 压缩策略
│   │   │   └── index.ts
│   │   └── tests/
│   ├── tts-engine/             # TTS 引擎
│   │   ├── src/
│   │   │   ├── providers/      # TTS 提供商
│   │   │   ├── cache/          # 缓存管理
│   │   │   └── index.ts
│   │   └── tests/
│   ├── memory-tree/            # 记忆系统
│   │   ├── src/
│   │   │   ├── storage/        # 存储层
│   │   │   ├── indexer/        # 索引层
│   │   │   └── index.ts
│   │   └── tests/
│   └── tools/                  # 外部工具集成
│       ├── src/
│       │   ├── feishu/         # 飞书
│       │   ├── weather/        # 天气
│       │   └── index.ts
│       └── tests/
├── data/                       # 数据文件
│   ├── memory/                 # 记忆存储
│   ├── persona/                # 人设配置
│   └── cache/                  # 缓存文件
├── docker-compose.yml
├── pnpm-workspace.yaml
└── package.json
```

### 18.2 核心模块接口设计

#### 18.2.1 MusicProvider 抽象层（`packages/music-provider`）

```typescript
// packages/music-provider/src/index.ts
export interface MusicProvider {
  // 搜索
  search(keyword: string, options?: SearchOptions): Promise<Track[]>;

  // 歌单
  getPlaylist(id: string): Promise<Playlist>;
  getUserPlaylists(userId: string): Promise<Playlist[]>;

  // 播放
  getPlayUrl(trackId: string, quality?: AudioQuality): Promise<PlayUrl>;
  getLyric(trackId: string): Promise<Lyric>;

  // 候选池
  syncTrackPool(sources: TrackSource[]): Promise<SyncResult>;
  pickCandidates(criteria: FilterCriteria): Promise<Track[]>;
}

// 候选池管理
export interface TrackPoolManager {
  // 每日全量建池
  rebuildPool(sources: TrackSource[]): Promise<void>;

  // 增量同步
  incrementalSync(delta: TrackDelta): Promise<void>;

  // 可播性检查
  checkAvailability(tracks: Track[]): Promise<AvailabilityResult>;

  // 粗筛
  filter(criteria: FilterCriteria): Track[];
}
```

**设计要点**：
- **插件化**：每个音乐源实现 `MusicProvider` 接口
- **候选池独立**：`TrackPoolManager` 单独管理，支持每日重建 + 增量同步
- **可播性标记**：`available` + `fee` 字段，粗筛只取可播

#### 18.2.2 LLM 适配层（`packages/llm-adapter`）

```typescript
// packages/llm-adapter/src/types.ts
export type LLMBackend = 'chat' | 'cursor';

export interface UnifiedLLMConfig {
  backend: LLMBackend;
  provider: string;
  model: string;
  apiKey: string;
  baseUrl?: string;           // chat
  cursor?: {
    runtime: 'local' | 'cloud';
    transport: 'sdk' | 'rest';
    timeoutMs: number;
    blockTools: boolean;
  };
}

export interface LLMCompleteResult {
  raw: string;
  promptTokens: number;
  completionTokens: number;
  backend: LLMBackend;
  runId?: string;
  agentId?: string;
}

// packages/llm-adapter/src/complete.ts
export async function complete(
  config: UnifiedLLMConfig,
  messages: ChatMessage[],
  sessionStore?: CursorSessionStore,
): Promise<LLMCompleteResult>;

// packages/llm-adapter/src/index.ts（上层仍暴露）
export interface LLMAdapter {
  complete(request: LLMRequest): Promise<LLMResponse>;
  route(scene: Scene, context: Context): UnifiedLLMConfig;
  validateOutput(raw: string, schema: ZodSchema): ValidationResult;
  trackUsage(usage: UsageMetrics): void;
}

export interface ModelRouter {
  selectModel(scene: Scene): UnifiedLLMConfig;
  fallback(error: LLMError, current: UnifiedLLMConfig): UnifiedLLMConfig;
  // cursor 失败 → chat；chat 失败 → 抛出让 4.5 规则兜底
}

export interface CursorSessionStore {
  getAgentId(): string | null;
  setAgentId(id: string): void;
  clearAgentId(): void;
}
```

**设计要点**：

- **双 Backend、统一出口**：Hub 只调 `complete()` + `parseClaudioOutput` / `validatePlayIds`
- **chat**：OpenAI `chat/completions` + `response_format: json_object`
- **cursor**：Cursor 对话式 Agent API — `prompt`/`send` → `result` → `extractJson` → **同一校验链**（不是改代码专用接口）
- **场景路由**：默认见 4.6；prefs 可 override 任意 scene 的 backend
- **降级**：cursor → chat → 规则（4.5）；Codex CLI 为第三条路径（Step 18，≠ SDK）
- **成本埋点**：`usage_log.backend` + cursor 的 `run_id` / `agent_id`

#### 18.2.3 Context 组装引擎（`packages/context-engine`）

```typescript
// packages/context-engine/src/index.ts
export interface ContextEngine {
  // 七段组装
  assemble(request: ContextRequest): Promise<AssembledContext>;

  // 压缩
  compress(context: AssembledContext, budget: number): CompressedContext;
}

// 七段组装器
export interface ContextSegmentAssembler {
  // 1. System 人设
  assembleSystem(): Promise<SystemSegment>;

  // 2. User Corpus 语料
  assembleUserCorpus(): Promise<UserCorpusSegment>;

  // 3. Environment 环境
  assembleEnvironment(): Promise<EnvironmentSegment>;

  // 4. Memory 记忆
  assembleMemory(): Promise<MemorySegment>;

  // 5. Track Pool 候选曲库（核心）
  assembleTrackPool(criteria: FilterCriteria): Promise<TrackPoolSegment>;

  // 6. User Input 用户输入
  assembleUserInput(input: string): Promise<UserInputSegment>;

  // 7. Execution Trace 执行轨迹
  assembleExecutionTrace(): Promise<ExecutionTraceSegment>;
}

// 压缩策略
export interface CompressionStrategy {
  // 歌单限字段
  compressPlaylist(tracks: Track[], limit: number): Track[];

  // play_log rollup
  rollupPlayLog(logs: PlayLog[]): PlayLogSummary;

  // Token 预算控制
  fitToBudget(context: string, budget: number): string;
}
```

**设计要点**：
- **七段模块化**：每段独立组装，便于测试和扩展
- **候选池注入**：第5段是防幻觉核心，必须包含真实 ID
- **压缩策略**：Token 预算控制，避免 prompt 过长

#### 18.2.4 播放队列状态机（`apps/hub/src/core/state`）

```typescript
// apps/hub/src/core/state/playback-machine.ts
export interface PlaybackState {
  status: 'idle' | 'playing' | 'speaking' | 'paused';
  currentTrack: Track | null;
  queue: QueueItem[];
  speechAudio: AudioState | null;
  musicAudio: AudioState;
}

export interface PlaybackMachine {
  // 状态转换
  transition(event: PlaybackEvent): PlaybackState;

  // 入队
  enqueue(items: QueueItem[]): void;

  // 下一首
  next(): Promise<Track>;

  // 口播控制
  startSpeech(audio: AudioState): void;
  endSpeech(): void;

  // 音量 ducking
  duckMusic(): void;
  restoreMusic(): void;
}

// 事件定义
type PlaybackEvent =
  | { type: 'PLAY'; track: Track }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'NEXT' }
  | { type: 'SKIP' }
  | { type: 'SPEECH_START'; audio: AudioState }
  | { type: 'SPEECH_END' }
  | { type: 'QUEUE_UPDATE'; items: QueueItem[] };
```

**设计要点**：
- **单一真相源**：Hub 内存为权威，PWA 是受控端
- **状态机模式**：清晰的状态转换，避免竞态条件
- **双轨设计**：`musicAudio` + `speechAudio`，支持 ducking

#### 18.2.5 调度引擎（`apps/hub/src/core/engine`）

```typescript
// apps/hub/src/core/engine/scheduler.ts
export interface SchedulerEngine {
  // 注册任务
  register(job: ScheduledJob): void;

  // 触发执行
  trigger(jobId: string, context: TriggerContext): Promise<void>;

  // 获取今日计划
  getTodayPlan(): Promise<DayPlan>;
}

export interface ScheduledJob {
  id: string;
  cron: string;
  scene: Scene;
  handler: JobHandler;
  retryPolicy?: RetryPolicy;
}

// 任务处理器
export interface JobHandler {
  // 执行任务
  execute(context: TriggerContext): Promise<JobResult>;

  // 降级处理
  fallback(error: Error): Promise<JobResult>;
}
```

**设计要点**：
- **Cron 驱动**：每日建池、晨间节目、整点检查
- **场景关联**：每个 job 关联 LLM scene，自动选模型
- **降级策略**：失败时有兜底方案

### 18.3 数据流设计

#### 18.3.1 用户聊天流

```
用户输入 → Router(命令检测)
    ↓
Context组装(七段) → 候选池粗筛(40-80首)
    ↓
LLM调用(DeepSeek) → Zod校验 → ID白名单验证
    ↓
成功: play[]入队 → WebSocket广播 → PWA播放
失败: 降级选曲 → 规则补位 → 入队
```

#### 18.3.2 定时节 目流

```
Cron触发(07:00) → Scheduler唤醒
    ↓
Context组装(环境+记忆+候选池)
    ↓
LLM生成口播+选曲 → TTS合成
    ↓
队列: say → play[] → ducking控制
    ↓
WebSocket通知 → PWA接续播放
```

#### 18.3.3 候选池同步流

```
每日凌晨(04:00) → 全量建池
    ↓
拉取歌单+收藏+每日推荐 → upsert track_pool
    ↓
批量song/url检查 → 标记available
    ↓
可选: 离线打tags(流派/情绪)
    ↓
每20分钟: 增量同步(变更歌单)
```

### 18.4 关键设计模式

#### 18.4.1 插件模式（音乐源、LLM Provider）

```typescript
// 插件注册表
export class PluginRegistry {
  private providers = new Map<string, MusicProvider>();
  private llms = new Map<string, LLMAdapter>();

  registerMusicProvider(name: string, provider: MusicProvider): void {
    this.providers.set(name, provider);
  }

  registerLLMProvider(name: string, adapter: LLMAdapter): void {
    this.llms.set(name, adapter);
  }

  getMusicProvider(name: string): MusicProvider {
    return this.providers.get(name) ?? throw new Error(`Unknown provider: ${name}`);
  }
}
```

#### 18.4.2 管道模式（Context 组装）

```typescript
// 管道处理器
export class Pipeline<T> {
  private processors: Processor<T>[] = [];

  pipe(processor: Processor<T>): this {
    this.processors.push(processor);
    return this;
  }

  async execute(input: T): Promise<T> {
    let result = input;
    for (const processor of this.processors) {
      result = await processor.process(result);
    }
    return result;
  }
}

// 使用示例
const contextPipeline = new Pipeline<Context>()
  .pipe(new SystemAssembler())
  .pipe(new UserCorpusAssembler())
  .pipe(new EnvironmentAssembler())
  .pipe(new MemoryAssembler())
  .pipe(new TrackPoolAssembler())
  .pipe(new UserInputAssembler())
  .pipe(new ExecutionTraceAssembler())
  .pipe(new ContextCompressor());
```

#### 18.4.3 观察者模式（状态同步）

```typescript
// 状态变更通知
export class StateNotifier {
  private listeners = new Map<string, Set<Listener>>();

  on(event: string, listener: Listener): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener);
  }

  emit(event: string, data: any): void {
    this.listeners.get(event)?.forEach(listener => listener(data));
  }
}

// WebSocket 广播
stateNotifier.on('now_playing', (track) => {
  wsServer.broadcast({ type: 'NOW_PLAYING', data: track });
});
```

#### 18.4.4 策略模式（降级处理）

```typescript
// 降级策略链
export class FallbackChain {
  private strategies: FallbackStrategy[] = [];

  addStrategy(strategy: FallbackStrategy): this {
    this.strategies.push(strategy);
    return this;
  }

  async execute(context: FallbackContext): Promise<Track> {
    for (const strategy of this.strategies) {
      try {
        return await strategy.select(context);
      } catch (error) {
        continue; // 尝试下一个策略
      }
    }
    throw new Error('All fallback strategies failed');
  }
}

// 注册降级策略
const fallbackChain = new FallbackChain()
  .addStrategy(new LLMRetryStrategy())      // 重试 LLM
  .addStrategy(new CandidatePoolStrategy())  // 从候选池选
  .addStrategy(new PlaylistSnapshotStrategy()) // 从快照选
  .addStrategy(new RandomStrategy());        // 随机选
```

### 18.5 依赖关系图

```
apps/hub
  ├── packages/shared (类型)
  ├── packages/music-provider (音乐)
  ├── packages/llm-adapter (AI)
  ├── packages/context-engine (Context)
  ├── packages/tts-engine (TTS)
  ├── packages/memory-tree (记忆)
  └── packages/tools (工具)

apps/pwa
  ├── packages/shared (类型)
  └── apps/hub (API 调用)

packages/music-provider
  └── packages/shared

packages/llm-adapter
  └── packages/shared

packages/context-engine
  ├── packages/shared
  ├── packages/music-provider (候选池)
  └── packages/memory-tree (记忆)

packages/tts-engine
  └── packages/shared
```

### 18.6 实施建议

#### Phase 1 优先级

1. **Step 0-1**：Monorepo + MusicProvider 基础接口
2. **Step 2-3**：Hub 骨架 + 播放队列状态机
3. **Step 4-5**：候选池 + Context 组装（核心防幻觉）
4. **Step 6-7**：LLM 适配 + 降级兜底
5. **Step 8-10**：Vue PWA + 生产部署

#### 关键原则

1. **接口先行**：先定义 `MusicProvider`、`LLMAdapter` 等接口，再实现
2. **测试驱动**：每个 packages 都有单元测试，mock 外部依赖
3. **渐进增强**：先跑通竖切链路，再叠模块
4. **配置驱动**：模型、音乐源、TTS 都通过配置切换

---

## 附录 A：设计优点总结

1. **防幻觉机制优秀**：候选歌曲池(track_pool)三段式设计非常聪明
2. **降级兜底完善**：LLM 失败、ID越界、不可播等场景都有处理
3. **成本控制意识强**：context-compress、TTS缓存、模型路由
4. **前后端分离清晰**：SPA + BFF 模式，Hub 充当中枢

## 附录 B：已知问题、风险与规避（审查记录）

> 本节汇总方案审查与落地过程中发现的问题。状态：**已纳入** = 正文/步骤已写对策；**待实现** = 方案有约束，代码未做；**需注意** = 运行时/集成约束，无法单靠代码消除。

### B.1 LLM 与 Context

| # | 问题 | 状态 | 规避措施 |
|---|------|------|----------|
| B1.1 | **LLM 幻觉歌曲 ID**：模型编造 `songId`，`getPlayUrl` 失败 | 已纳入 | 4.4 候选池 + 粗筛子集注入；4.1 约束 `id ∈ 子集`；Hub Zod 校验 + 4.5 降级 |
| B1.2 | **多条 `system` 导致 API 400**：`messages[1].role must be 'user' or 'assistant', but got 'system'` | 已纳入 | Context 七段**合并为一条** `messages[0].system`，禁止在中间插 system；`llm-adapter` 做 `normalizeMessages()`（见 B.6） |
| B1.3 | **部分国产 API 不支持 messages 内 system** | 需注意 | 适配层检测 provider：不支持时改顶层 `system` 字段或合并进首条 `user` |
| B1.4 | **Context 未压缩时 token 暴涨** | 已纳入 | Step 10 `context-compress`；`budgetTokens≈6000`；用 tokenizer 计数，勿按字符估算 |
| B1.5 | **LLM 超时 / 非法 JSON** | 已纳入 | 重试 1 次 + 4.5 降级链（候选池 → 快照 → 随机） |

### B.2 音乐与网易云

| # | 问题 | 状态 | 规避措施 |
|---|------|------|----------|
| B2.1 | **VIP 歌曲并非「有会员就全可播」** | 已纳入 | 数字专辑/付费单曲、灰色下架、高音质档失败仍不可播；建池时 `song/url` 标 `available` |
| B2.2 | **播放 URL 有时效** | 已纳入 | `/api/stream` 每次实时解析，不缓存过期直链；Step 3 优先 302 |
| B2.3 | **Cookie 过期** | 已纳入 | Step 1：`login/status` 检测；失效置 `expired` + Settings「重新扫码」 |
| B2.4 | **自建 API 合规与风控** | 需注意 | 仅个人内网自用；不暴露 `music-api` 公网；接口变更需跟进社区版 |
| B2.5 | **纯歌单池易「老歌循环」** | 已纳入 | 每日推荐 + `search` 探索通道扩池；粗筛「最近少播」 |

### B.3 播放与多端

| # | 问题 | 状态 | 规避措施 |
|---|------|------|----------|
| B3.1 | **手机 PWA 无法无手势自动出声** | 已纳入 | 第一节：打开接续 / 推送点一下开始；常驻设备或 UPnP 才无人值守外放 |
| B3.2 | **多端同时打开状态冲突** | 已纳入 | Hub 内存为单一真相源 + `WS /stream` 广播；PWA 受控端不自行切歌 |
| B3.3 | **单 `<audio>` 口播与音乐硬切体验差** | 已纳入 | Step 9 双轨 + Step 11 ducking / crossfade |
| B3.4 | **Hub 全量代理音频带宽翻倍** | 已纳入 | Step 3：优先 302 直链；仅必要时代理并透传 `Range` |
| B3.5 | **播放中曲目突然不可播** | 已纳入 | 队列 `error` 事件 → 自动跳过 + 池内补位（4.5） |

### B.4 工程与运维

| # | 问题 | 状态 | 规避措施 |
|---|------|------|----------|
| B4.1 | **`better-sqlite3` 同步写阻塞事件循环** | 需注意 | WAL 模式；memory-tree 批量摘要分片或放队列 |
| B4.2 | **`X-Local-Token` / stream 鉴权** | 已纳入 | Settings 生成 token → Header；stream 用短时 ticket，**禁止 query 永久 token**（第十节、附录 D.2） |
| B4.3 | **成本估算无实测** | 已纳入 | Step 6 `usage_log`；Step 16 `GET /api/usage` 面板 |
| B4.4 | **测试缺失导致回归** | 已纳入 | 第十七节：P0 测候选池/校验/降级；外部 API 全 mock |
| B4.5 | **模块职责过重**（context/router 膨胀） | 已纳入 | Phase 1 扁平 hub；第十八节为 Phase 2+ 演进（附录 C.2） |

### B.5 产品与体验

| # | 问题 | 状态 | 规避措施 |
|---|------|------|----------|
| B5.1 | **定时节目在手机上只能「提醒后手动开」** | 已确认接受 | 不追求锁屏后台自动播；MediaSession + 推送提醒 |
| B5.2 | **TTS 费用可能高于 LLM** | 需注意 | `say` 文本 hash 缓存；口播长度在 `dj-persona.md` 限制 |
| B5.3 | **iOS PWA 安装需 HTTPS** | 需注意 | 生产内网用 mkcert；或仅桌面/安卓主用 |

### B.6 `llm-adapter` 消息规范化（针对 B1.2 / B1.3）

**错误示例**（会触发 400）：

```json
{
  "messages": [
    { "role": "system", "content": "人设" },
    { "role": "system", "content": "候选曲库" },
    { "role": "user", "content": "来点爵士" }
  ]
}
```

**正确示例**：

```json
{
  "messages": [
    {
      "role": "system",
      "content": "【人设】...\n【语料】...\n【候选曲库 id+name+artist】...\n【记忆】..."
    },
    { "role": "user", "content": "来点爵士" }
  ]
}
```

**适配层伪代码**（`packages/llm-adapter/normalize-messages.ts`）：

```ts
export function normalizeMessages(raw: ChatMessage[], provider: string): ChatMessage[] {
  const systemParts = raw.filter((m) => m.role === 'system').map((m) => m.content);
  const dialog = raw.filter((m) => m.role === 'user' || m.role === 'assistant');

  if (providerSupportsSystemInMessages(provider)) {
    return [{ role: 'system', content: systemParts.join('\n\n') }, ...dialog];
  }
  // 不支持 system 时：合并进首条 user 或使用顶层 system 字段
  return dialog;
}
```

**规则摘要**：

1. Context 七段组装后**只产出一条 system**（或 provider 规定的等价字段）。
2. 历史对话仅 `user` / `assistant` 交替，**禁止在历史中间再插 system**。
3. 每轮更新候选池时，**重写整条 system**，不要追加第二条 system。

### B.7 审查结论

- **P0（不做会坏）**：B1.1 候选池、B1.2 消息格式、B3.1 移动端约束、B2.1 可播性标记 → 正文已覆盖。
- **P1（稳定性）**：B1.5/B3.5 降级、B3.2 单一真相源、Step 顺序（先建池再 context）→ 已覆盖。
- **P2（体验/成本）**：B3.3 ducking、B3.4 302、B4.3 成本面板 → 已写入步骤。
- **P3（工程质量）**：B4.1/B4.2/B4.4/B4.5 → 部分待实现，实施时按 Step 0 起逐项落地。

### B.8 播放审计语义（实现必遵）

| 错误 | 正确 |
|------|------|
| 入队 `enqueue` 时写 `play_log` + `recordPlay()` | **确认开始播放**时写（PWA `playing` 事件 → `POST /api/playback-started`，或 Hub 在 `NOW_PLAYING` 切换且客户端 ack 后） |
| 跳过/切歌未标 `skipped` | 用户 SKIP 时更新上一条或写 `skipped=1` |

*违反上表会导致候选池「最近少播」与 Context 记忆失真（当前实现已知问题，见附录 D）。*

---

## 附录 C：方案文档审查与已修正项（2026-05-29）

本节记录**设计方案自身**曾有的不一致，已在正文中修正：

| # | 原问题 | 修正 |
|---|--------|------|
| C.1 | 16.0 流程图 Step 顺序与 16.1 表不一致 | 16.0 已对齐：先建池(4)再 Context(5) |
| C.2 | 第五节扁平模块 vs 第十八节分层/插件两套结构 | 第十八节标为 Phase 2+；Phase 1 以第五节为准 |
| C.3 | `playlists.json` 与 `track_pool` 双主数据源 | 主数据 `track_pool`；json 仅备份/导出 |
| C.4 | 候选 40～80 首 vs compress 6000 token 矛盾 | 注入 LLM **15～25 首**；字段极简 |
| C.5 | 「早间新闻 09:30」无资讯源易幻觉 | 改为晨间口播；新闻需 RSS 单列 Phase 3+ |
| C.6 | 多端 WS 与 Phase 1 范围混淆 | Phase 1 单端 HTTP；WS 从 Step 12 |
| C.7 | 缺少冷启动 on-demand sync | Step 4 / 4.4 已补 |
| C.8 | 部署仅 localhost，手机 PWA 不可达 | 第八节补 LAN/Tailscale/HTTPS |
| C.9 | Memory Tree 摘要是否用 LLM 未定义 | **Phase 2 默认规则统计**（时段/风格/跳过率）；LLM 摘要可选 |
| C.10 | Scheduler 误用 Codex CLI | Scheduler **硬编码 `LLM_MODE=api`**；CLI 仅 dev；Scheduler 可用 **`LLM_BACKEND=cursor`**（SDK/REST），仍禁止 CLI |
| C.11 | 混淆 Cursor「Agent API」与 OpenAI `chat/completions` | 二者**都是 API**；adapter 层分别实现，上层 `complete()` 对齐（§4.2.0）；勿写成「cursor 不能接 Claudio」 |

---

## 附录 D：当前实现审查与整改清单（对照 `tmusic/` 仓库）

> 来源：实现审查结论（2026-05-29）。仓库已基本具备 Phase 1 主干；下列为**与方案仍不一致或影响正确性**的项，按优先级整改。

### D.1 当前状态摘要

- **已有**：monorepo、Hub、PWA、`music-provider`、`track-pool`、`llm-adapter`、`PlaybackCoordinator`、`normalizeMessages`、`validatePlayIds`、`compressForLLM`、`usage_log`、302 `/api/stream`、pool 内 id 校验等。
- **未做（符合 Phase 2/3）**：`WS /stream`、TTS、scheduler、memory-tree、sync-worker、**双 Backend llm-adapter（chat + cursor）**、多模型 Settings 面板。

### D.2 P0 — 必须先修

| 项 | 现状 | 方案要求 | 建议改法 |
|----|------|----------|----------|
| **play_log 时机** | `enqueueResolvedTracks` 入队即写 | 仅「确认播放」时写（B.8） | 新增 `POST /api/playback-started`；或仅在 `handleNext` 成为当前曲且客户端 ack 后写 |
| **stream 鉴权** | `LOCAL_TOKEN` 在 query | 禁止长期 token 进 URL（第十节） | 短时 `stream ticket` 或 session cookie；audio URL 不带永久 token |
| **chat 校验** | 仅 `trim()` | `ChatRequestSchema` 限长/类型 | Hub `/api/chat` 用 shared Zod 校验 |

### D.3 P1 — Phase 1 清单缺口

| 项 | 现状 | 方案要求 |
|----|------|----------|
| WebSocket | 无 | Step 12；Phase 1 可暂缓，但文档已标单端 |
| Context Memory | 仅 `play_log` | Step 5 含最近 `messages` |
| 双轨 Player | `useAudio` 未接入 `PlayerView` | Step 9 必须接线 |
| MediaSession | 仅 `nexttrack` | play/pause/previoustrack |
| 工程清单 | 无 `.env.example`；`pnpm dev` 未含 music-api | Step 0 |
| `pickCandidates` limit | 代码可能仍为 60 | 方案 **15～25** 注入 LLM |

### D.4 测试缺口（对照第十七节）

优先补：**fallback-chain** 四条路径、**coordinator 并发**、**play_log 语义**、**music-provider** 分支（非 placeholder）、**`/api/chat` 集成**（mock LLM/music）。

### D.5 建议整改顺序

1. **P0**：play_log 时机 → stream ticket → chat schema  
2. **P1**：messages 进 Context → Player 双轨/MediaSession → `.env.example` + dev 脚本  
3. **Phase 2**：WebSocket → TTS → scheduler  
4. **Phase 3**：双 Backend llm-adapter（Step 16～17）→ Codex CLI（Step 18）  
5. **测试**：P0/P1 自动化覆盖  

*最后更新：合并方案审查 + 实现审查 + 双 Backend LLM（OpenAI Chat API + Cursor 对话式 Agent API），与正文 §4.2.0 / §4.6 / Step 16 交叉引用。*
