# Claudio 双端并存方案（PWA + Tauri 桌宠）

> 版本：2026-07-02（v2，含风险审查修复）  
> 形态：**方案 C** — 手机继续 PWA，桌面以 Tauri 桌宠为主入口，共享 `packages/*` + Hub  
> 参考：[BongoCat](https://github.com/ayangweb/BongoCat)（Tauri 壳 + Vue）、[VPet](https://github.com/LorisYounger/VPet)（状态机动画设计，不集成 WPF 本体）

## 修订记录

- **v2**：审查发现 v1 存在 CORS 未配置、限流 key 冲突、Token 分发方式模糊、autoplay 假设未验证、Pet-2/3 时间线过于乐观等问题。本版新增 **Phase Pet-0.5 技术验证 spike**，并修正相关章节（见 §5.3、§7.6、§8.1、§10、§12）。

---

## 一、目标与原则

### 1.1 产品目标

| 端 | 角色 | 核心场景 |
|----|------|----------|
| **PWA** | 移动 / 轻量全屏 | 通勤、睡前、添加到主屏；三 Tab（播放 / 资料 / 设置） |
| **Desktop Pet** | 桌面常驻 DJ 伴侣 | 透明置顶小窗、托盘、聊天换歌、口播时宠物动画（Phase 2+） |

两端的 **电台大脑只有一个**：Hub（`localhost:3000`）。不允许桌面端、手机端各维护一套队列或各自调 LLM。

### 1.2 架构原则

1. **Hub 单一真相源** — 队列、播放状态、LLM、track_pool、Cookie 只在 Hub。
2. **UI 薄客户端** — PWA 与桌宠都是「视图 + 本地播放 + 输入」，不写业务规则。
3. **共享契约优先** — 类型、API、Store 逻辑抽到 `packages/`，避免 copy-paste。
4. **先 HTTP 后 WebSocket** — Phase 1 继续 REST；Step 12 WS 上线后两客户端同时接入。
5. **桌宠不 fork Hub** — Tauri 只包 UI；Hub 仍独立进程（或可选内嵌 spawn，见 §7.3）。

---

## 二、总体架构

```mermaid
flowchart TB
  subgraph clients [Clients — 两套 UI]
    PWA[PWA :5173 / 静态托管]
    Pet[Desktop Pet Tauri]
  end

  subgraph shared [packages — 共享]
    SH[shared 类型 Schema]
    CC[client-core API Store WS]
    Theme[ui-theme 可选]
  end

  subgraph hub [apps/hub — 不变核心]
    API[REST /api/*]
    WS[WebSocket /stream Phase2]
    Coord[PlaybackCoordinator]
    LLM[llm-adapter]
    Music[music-provider]
    DB[(state.db track_pool)]
  end

  subgraph deps [本地依赖]
    Docker[music-api :3001]
  end

  PWA --> CC
  Pet --> CC
  CC --> SH
  PWA --> API
  Pet --> API
  PWA -.-> WS
  Pet -.-> WS
  API --> Coord
  WS --> Coord
  Coord --> LLM
  Coord --> Music
  Coord --> DB
  Music --> Docker
```

**数据流（与现设计一致）**：

- 用户输入 → `POST /api/chat` → Coordinator → LLM → 入队 → 客户端 `GET /api/now` 或 WS `NOW_PLAYING`
- 音频：客户端 `<audio>` → `GET /api/stream-ticket` → `GET /api/stream?ticket=` → 302 网易云直链

---

## 三、Monorepo 目录结构（目标态）

```
tmusic/
├── apps/
│   ├── hub/                 # 不变：Fastify BFF + SQLite
│   ├── pwa/                 # 移动 / 浏览器全屏 UI
│   └── desktop-pet/         # 新增：Tauri 2 + Vue 3
│       ├── src/             # 桌宠 UI（Vue）
│       ├── src-tauri/       # Rust：窗口、托盘、系统 API
│       └── package.json
├── packages/
│   ├── shared/              # 已有：类型 + Zod
│   ├── client-core/         # 新增：Hub 客户端 + Pinia store + WS
│   ├── ui-theme/            # 可选：粉白主题 token（CSS vars）
│   ├── music-provider/      # 已有：仅 Hub 使用
│   ├── llm-adapter/         # 已有：仅 Hub 使用
│   └── track-pool/            # 已有：仅 Hub 使用
├── docker-compose.yml
└── data/
```

### 3.1 从现有代码迁移

| 现状 | 目标 |
|------|------|
| `apps/pwa/src/api/client.ts` | → `packages/client-core/src/hub-client.ts` |
| `apps/pwa/src/stores/player.ts` | → `packages/client-core/src/stores/player.ts` |
| `apps/pwa/src/composables/useMediaSession.ts` | 留 PWA；桌宠用 Tauri 媒体键 / 可选 |
| `apps/pwa/src/components/*` | 留 PWA；桌宠新建宠物组件 |

**约束**：`client-core` 不得依赖 `window` 以外的平台 API；存储抽象为 `TokenStorage` 接口（localStorage / Tauri store）。

---

## 四、packages/client-core 设计

### 4.1 模块划分

```
packages/client-core/
├── src/
│   ├── hub-client.ts       # fetch + X-Local-Token + 错误类型
│   ├── stream-audio.ts     # resolveAudioStreamUrl
│   ├── token-storage.ts    # interface + web 实现
│   ├── stores/
│   │   └── player.ts       # 从 pwa 迁入，平台无关
│   ├── ws/
│   │   └── hub-stream.ts   # Phase 2：连接 /stream，派发 StreamEvent
│   └── index.ts
└── package.json              # deps: pinia, @claudio/shared
```

### 4.2 HubClient 配置

```typescript
interface HubClientConfig {
  baseUrl: string;           // PWA: ''（vite proxy）| Pet: 'http://127.0.0.1:3000'
  clientId: 'pwa' | 'pet';   // 注入 X-Client-Id，避免限流桶共享（见 §5.3）
  getToken: () => string;
  onUnauthorized?: () => void;
}
```

### 4.3 PlayerStore（两客户端共用）

保持现有 action：`fetchNow`、`next`、`chat`、`reportPlaybackStarted`、`unlock`。

**新增（桌宠专用 state，Hub 不存）**：

```typescript
type PetMood = 'idle' | 'listening' | 'thinking' | 'playing' | 'speaking' | 'error';

// 由 store 或 composable 根据 loading / audio / WS 推导
function derivePetMood(snapshot, loading, audioPlaying, speaking): PetMood
```

---

## 五、Hub API 契约（扩展最小集）

### 5.1 已有 REST（两客户端共用）

| 方法 | 路径 | 用途 |
|------|------|------|
| GET | `/health` | 就绪检查 |
| GET | `/api/now` | 播放快照 |
| POST | `/api/next` | 下一首 |
| POST | `/api/chat` | 聊天选曲 |
| POST | `/api/playback-started` | 播放确认 |
| GET | `/api/stream-ticket` | 音频 ticket |
| GET | `/api/stream` | 302 直链 |
| GET/POST | `/api/netease/*` | 登录 / 同步 |
| POST | `/api/playlists/sync` | 建 track_pool |

### 5.2 Phase 2 新增（桌宠强依赖）

| 方法 | 路径 | 用途 |
|------|------|------|
| WS | `/stream` | 推送 `StreamEvent`（见 `shared/types/api.ts`） |
| GET | `/api/usage` | 设置页 LLM 用量（可选） |

**桌宠 vs PWA 对 WS 的需求**：

| 事件 | PWA | 桌宠 |
|------|-----|------|
| `NOW_PLAYING` | 可选（轮询兜底） | **推荐**（减少轮询） |
| `SPEAKING_*` | 可选 | **必须**（口播嘴型） |
| `RESUME_REQUIRED` | 提示打开 App | 托盘通知 + 宠物动画 |

Hub **不因双端改 Coordinator 逻辑**；仅在 mutating 后 `emit` 给 WS 订阅者（Step 12 已有规划）。

### 5.3 跨源与限流（新增，修复 v1 遗漏）

**CORS**：PWA 走 vite proxy 同源，Tauri 窗口 origin 是 `tauri://localhost`（macOS）或 `http://tauri.localhost`，与 Hub `127.0.0.1:3000` **不同源**，系统 WebView 会按标准 CORS 规则拦截 `fetch`。Hub 必须显式处理，二选一：

1. **Hub 加 `@fastify/cors`**，`origin` 白名单固定为 `['tauri://localhost', 'http://tauri.localhost']`（开发态可加 `http://localhost:1420` 等 Tauri dev server 地址），**不开放 `*`**。
2. **桌宠改用 Tauri `http` 插件**（Rust 层发请求）替代浏览器 `fetch`，天然绕开 webview 的 CORS 限制，Hub 侧无需改动。

两者选一即可，**方案默认选 1**（改动集中在 Hub，client-core 的 `fetch` 逻辑两端复用不用分叉）；Pet-0.5 spike 需验证选 1 是否可行，若 WebView 版本对 CORS 处理有例外再切方案 2。

**限流 key 冲突**：现有 `createRateLimit` 以 `X-Local-Token` 为桶 key（见 `apps/hub/src/middleware/rate-limit.ts`）。PWA 与桌宠共用同一个 `LOCAL_TOKEN` 时会共享同一限流桶，双端同时使用会互相导致 429。

**修复**：请求头新增 `X-Client-Id`（如 `pwa` / `pet`），限流 key 改为 `token + client-id` 组合；`client-core` 的 `HubClientConfig` 增加 `clientId` 字段，自动注入该 Header。

---

## 六、PWA 端（手机 / 浏览器）

### 6.1 定位

- **不全删**：作为移动端主入口、设置页（扫码登录、Token、同步歌单）。
- **不做桌宠能力**：无透明窗、无托盘、无全局置顶。

### 6.2 改动范围（迁移期）

1. 依赖 `@claudio/client-core`，删除本地 `api/client.ts` + `stores/player.ts` 重复。
2. 保留 `views/`、`components/`、PWA manifest、vite-plugin-pwa。
3. 设置页 `NeteaseLogin.vue` 可抽到 `packages/client-core` 的 `NeteaseLoginPanel.vue`（两客户端共用）。

### 6.3 生产部署（不变）

`NODE_ENV=production` → Hub 托管 `apps/pwa/dist`，单端口 `:3000`。

---

## 七、Desktop Pet 端（Tauri）

### 7.1 技术栈

| 层 | 选型 | 理由 |
|----|------|------|
| 壳 | **Tauri 2** | 与 BongoCat 同路线；体积小、跨 macOS/Win/Linux |
| UI | **Vue 3 + Pinia** | 与 PWA 一致，复用 client-core |
| 样式 | Tailwind + `@claudio/ui-theme` | 粉白轻透主题延续 |
| 动画 | CSS Sprite / Lottie / 序列 PNG | 自研猫狗素材，避免 VPet 版权 |

### 7.2 窗口模型

```mermaid
stateDiagram-v2
  [*] --> Mini: 默认
  Mini --> Panel: 双击 / 右键菜单
  Panel --> Mini: 收起
  Mini --> Tray: 关闭按钮（最小化到托盘）
  Tray --> Mini: 托盘点击
```

| 模式 | 尺寸 | 行为 |
|------|------|------|
| **Mini** | ~240×280 px | 透明背景、仅宠物 + 气泡 + 迷你控制条 |
| **Panel** | ~360×480 px | 展开：当前曲、聊天输入、同步状态 |
| **Tray** | — | 系统托盘：播放/暂停、下一首、退出 |

Tauri 配置要点：

- `transparent: true`、`decorations: false`、`alwaysOnTop: true`（可设置关闭）
- `drag` 区域：宠物本体可拖拽
- macOS：`hiddenTitle` + 安全区

### 7.3 Hub 生命周期（桌面）

**推荐默认：Hub 独立进程**（与现 dev 流程一致）

```bash
# 用户安装后
claudio-hub          # 或 pnpm --filter hub start
Claudio Pet.app        # Tauri 启动，连接 127.0.0.1:3000
```

**可选增强（Phase Pet-3）**：Tauri 启动时检测 `/health`，未就绪则：

- spawn `hub` 子进程（sidecar），或
- 提示「请先启动 Claudio Hub」

不建议把 Hub 打进 Tauri 主进程（Node 与 Rust 混跑增加复杂度）。

### 7.6 macOS 分发限制（新增，修复 v1 遗漏）

- **签名与公证**：`transparent + alwaysOnTop` 的原生 App 若未经 Apple 签名/公证，Gatekeeper 会直接拦截打开。没有 Apple Developer Program 账号（$99/年）时，只能自签名 + 用户手动"右键打开"绕过，无法做到"双击即用"。这一约束必须在 Phase Pet-3 排期前确认是否购买开发者账号，否则验收标准需要降级为"仅限已知如何绕过 Gatekeeper 的用户"。
- **本地网络权限弹窗**：macOS 15+ 对 App 访问 `127.0.0.1` 其他端口的进程会弹「本地网络」授权提示，首次启动会打断体验，需在 Pet-1 验收里提前实测截图存档。
- **音频自动播放**：系统 WebView（WKWebView/WebView2）同样有 autoplay 限制，不因为是原生壳就自动解除。**不假设**"首次点击后可自动连续播放"，此假设必须在 Pet-0.5 spike 中验证，验证不通过则按 PWA 同等策略设计（每次切歌需用户交互或使用 WebView 提供的 muted-autoplay 白名单机制）。

### 7.4 宠物状态机

```mermaid
stateDiagram-v2
  idle --> listening: 输入框 focus
  listening --> thinking: 发送 chat
  thinking --> playing: NOW_PLAYING + audio play
  thinking --> idle: 错误/空响应
  playing --> speaking: SPEAKING_START
  speaking --> playing: SPEAKING_END
  playing --> idle: 队列空
  idle --> playing: 用户点「开始」
```

| 状态 | 动画 | 音频 |
|------|------|------|
| idle | 眨眼、摆尾 | 无 |
| listening | 耳朵竖起 | 无 |
| thinking | 音符转圈 | 无 |
| playing | 随节拍轻晃 | `<audio>` 播放 |
| speaking | 嘴型 / 声纹 | TTS 流（Phase 2） |

### 7.5 桌面专属能力

| 能力 | 实现 | 优先级 |
|------|------|--------|
| 全局快捷键 | Tauri `global-shortcut` | P1 |
| 开机自启 | Tauri plugin / 系统设置 | P2 |
| 媒体键 | Tauri + MediaSession | P1 |
| 通知 | Tauri notification（切歌 / 口播） | P2 |
| 点击穿透 | 仅宠物区域可点，其余穿透 | P3 |

---

## 八、认证与配置

| 配置项 | 存储位置 | PWA | 桌宠 |
|--------|----------|-----|------|
| `LOCAL_TOKEN` | localStorage / Tauri store | ✓ | ✓ |
| `netease_cookie` | Hub SQLite prefs | 经 Hub API | 经 Hub API |
| Hub URL | 默认同源 / 固定 localhost | vite proxy | `http://127.0.0.1:3000` |

**首次运行（桌面）**：

1. 启动 Hub + docker music-api
2. 桌宠检测 `/health` → 引导配置 Token
3. Panel 内扫码登录 + 同步歌单（复用 `NeteaseLoginPanel`）
4. 点击宠物 → `unlock()` → 开始播放

### 8.1 Token 分发（修正 v1 混淆写法）

v1 曾写"读 `.env` 自动填充"，这**只在开发者本机跑源码时成立**——`.env` 是仓库根目录文件，打包后的 Tauri App 运行在用户机器上根本访问不到这个路径。分场景明确：

| 场景 | Token 获取方式 |
|------|----------------|
| **开发态**（`pnpm dev:pet`，源码同机运行） | 允许 Tauri 进程读取仓库 `.env` 里的 `LOCAL_TOKEN` 自动填充，仅限本地开发，需判断 `import.meta.env.DEV` |
| **打包分发态**（Phase Pet-3 安装包） | 必须走手动输入或本机 Hub 启动日志复制粘贴；**不得**假设 App 能访问开发者的 `.env` |

`client-core` 的 `TokenStorage` 接口只负责"存取"，不负责"自动发现"，自动发现逻辑放在 `desktop-pet` 应用层并显式区分上表两种场景。

---

## 九、音频播放差异

| 项目 | PWA | 桌宠 |
|------|-----|------|
| 播放器 | 隐藏 `<audio>` | 同上 |
| autoplay | 需用户手势 | 首次点击宠物即可，后续可自动 |
| stream URL | 相对路径 + proxy | 绝对路径 `http://127.0.0.1:3000/api/stream?...` |
| 后台播放 | 受限 | 桌面可常驻（Hub 不断） |

`client-core/stream-audio.ts` 接收 `hubBaseUrl` 参数统一拼 URL。

---

## 十、分阶段实施路线

### Phase Pet-0 — 抽 shared 客户端（1 周）

- [ ] 新建 `packages/client-core`
- [ ] PWA 迁入 client-core，行为不变
- [ ] `pnpm test:p0` 全绿

**完成标准**：PWA 功能与迁移前一致。

### Phase Pet-0.5 — 技术验证 spike（2～3 天，新增）

在写任何桌宠业务代码前，先用一个空 Tauri 项目验证三个高风险假设，**任何一项不通过都要先改设计再进 Pet-1**：

- [ ] Hub 加 `@fastify/cors` 后，Tauri 窗口能否正常 `fetch` `http://127.0.0.1:3000/health`（验证 §5.3 CORS 方案）
- [ ] macOS 下 Tauri App 首次访问 `127.0.0.1:3000` 是否弹「本地网络」授权，截图记录交互流程
- [ ] Tauri WebView 播放 `<audio>`：验证连续切歌（无用户手势）是否会被 autoplay 策略拦截

**完成标准**：三项验证结论写入本文档 §5.3 / §7.6，Pet-1 按结论调整方案再开工。

### Phase Pet-1 — Tauri 最小桌宠（1～2 周）

- [ ] `apps/desktop-pet` 脚手架（Tauri + Vue）
- [ ] 透明小窗 + 托盘 + 拖拽
- [ ] 复用 `player` store：开始播放 / 下一首 / 聊天
- [ ] 静态 SVG 猫狗 + `derivePetMood` 三态（idle / thinking / playing）
- [ ] 手动 Token 输入 + 开发态 `.env` 自动填充（按 §8.1 区分场景）

**完成标准**：桌面 ONLY 桌宠即可听完一整首并完成 chat 换歌；双端（手机 + 桌宠）同时使用 `/api/chat` 不互相 429。

### Phase Pet-2 — 体验对齐 + WS（2～3 周，依赖 Hub Step 11/12 —— 目前尚未实现）

> **排期说明**：截至本版方案，Hub 尚无 WebSocket 路由与 TTS（Step 11/12 未开工）。以下工时**不含** Hub 侧 WS/TTS 本身的开发，若那部分未完成，本阶段无法启动，需并行或提前排期。

- [ ] （前置，Hub 侧）Step 12 WebSocket `/stream` 广播 `NOW_PLAYING` 等事件
- [ ] （前置，Hub 侧）Step 11 TTS，产出 `SPEAKING_START/END`
- [ ] client-core `hub-stream.ts`；桌宠订阅口播/切歌事件
- [ ] 全局快捷键、MediaSession
- [ ] Panel 模式 + 共用 `NeteaseLoginPanel`

**完成标准**：口播时宠物 speaking 动画；切歌无需轮询；Pet-1 阶段"多端状态滞后"问题在此阶段解决。

### Phase Pet-3 — 打包与分发（2～3 周，视是否购买 Apple 开发者账号浮动）

- [ ] 确认是否购买 Apple Developer Program（签名/公证，见 §7.6）；未购买则验收标准降级为"自签名 + 手动信任"
- [ ] Tauri build：macOS / Windows（Linux 可选）
- [ ] 决定 music-api（Docker 依赖）是否要 sidecar 化打进安装包，或明确本产品阶段仅面向"愿意自己跑 Docker"的用户
- [ ] 安装包内文档：Hub + Docker 一键脚本（若不 sidecar 化）
- [ ] 可选：sidecar 启动 Hub 进程

**完成标准**：明确本阶段目标用户是"技术爱好者自用"还是"非技术用户可双击安装"，两者对应不同的完成标准，**不能笼统写"非开发者双击即用"**（v1 的表述已确认不现实，除非同时完成 music-api sidecar 化）。

### 与原有 Phase 2 关系

| 原 Step | 双端影响 |
|---------|----------|
| 11 TTS | 桌宠消费 `SPEAKING_*` |
| 12 WebSocket | **两客户端同时接入** |
| 13 Scheduler | 桌宠收 `RESUME_REQUIRED`；PWA 通知 |
| 14～20 | Hub only，客户端无分叉 |

---

## 十一、开发命令（目标）

```json
{
  "dev": "pnpm --parallel --filter hub --filter pwa dev",
  "dev:pet": "pnpm --parallel --filter hub --filter desktop-pet dev",
  "dev:all": "pnpm --parallel --filter hub --filter pwa --filter desktop-pet dev",
  "build:pet": "pnpm --filter desktop-pet build"
}
```

---

## 十二、风险与边界

| 风险 | 缓解 |
|------|------|
| 两套 UI 漂移 | 业务进 client-core；UI 只改视图 |
| Tauri 学习成本 | 第一版不做 sidecar，Hub 仍 npm 启动 |
| 素材版权 | 自研 SVG/PNG，不打包 VPet 官方动画 |
| 移动端桌宠 | **不做**；PWA 保持全屏 |
| **CORS 阻断 Tauri 请求**（v2 新增） | Hub 加 `@fastify/cors` 白名单 tauri origin；Pet-0.5 spike 验证 |
| **限流桶双端共享导致 429**（v2 新增） | 限流 key 加 `X-Client-Id`；见 §5.3 |
| **Token 分发方式在打包态失效**（v2 新增） | 区分开发态/分发态，见 §8.1；不假设分发包能读 `.env` |
| **autoplay 在原生壳仍受限**（v2 新增） | Pet-0.5 spike 验证后再设计交互，不预先假设"点一次全自动" |
| **macOS 签名/公证成本**（v2 新增） | Phase Pet-3 前确认是否购买 Apple 开发者账号，未购买则降级验收标准 |
| **Docker 依赖阻碍"双击即用"**（v2 新增） | Phase Pet-3 明确目标用户群体（技术爱好者 vs 非技术用户），二选一调整验收标准 |
| **Pet-1 阶段多端状态滞后**（v2 新增） | 明确告知：WS 落地前（Pet-2），双端同时使用会有轮询延迟，不算 bug |
| **Pet-2 时间线依赖未完成的 Hub 功能**（v2 新增） | 排期中明确排除 Step 11/12 本身工时，需并行确认 |

---

## 十三、验收清单（双端并存 v2）

- [ ] Pet-0.5 spike 三项结论已记录（CORS / 本地网络权限 / autoplay）
- [ ] Hub 已加 CORS 白名单 + 限流 key 含 `X-Client-Id`，双端同时使用 `/api/chat` 不 429
- [ ] 手机 PWA：播放、聊天、设置、扫码、同步歌单正常（迁移 client-core 后行为不变）
- [ ] 桌面桌宠：透明窗、托盘、播放、聊天、下一首正常
- [ ] 两端同时开：队列状态经 Hub 一致（Pet-1 阶段允许轮询延迟，Pet-2 后 WS 消除延迟）
- [ ] `packages/client-core` 单测覆盖 store 与 hub-client
- [ ] 无 duplicated 的 Hub 业务逻辑在 PWA / desktop-pet
- [ ] Phase Pet-3 目标用户群体（技术爱好者 / 非技术用户）已明确，验收标准与之匹配

---

## 十四、建议的第一周任务（若开工）

1. 创建 `packages/client-core`，迁移 PWA api + store  
2. `pnpm create tauri-app` → `apps/desktop-pet`  
3. 桌宠 Mini 窗：宠物 SVG + 连接 Hub + 「开始收听」  
4. README 增加「桌面桌宠」章节  

---

## 附录：与 BongoCat / VPet 对照

| 项目 | 可借鉴 | 不照搬 |
|------|--------|--------|
| BongoCat | Tauri 透明窗、托盘、Vue 结构 | 键盘联动逻辑 |
| VPet | 多状态 PNG 动画、气泡说话 UI | WPF 栈、官方动画资源 |

Claudio 桌宠的「输入」是 **聊天选曲 + DJ 口播**，不是键鼠敲击 — 状态机应绑定 **Hub 播放管线**，而非系统 hook。
