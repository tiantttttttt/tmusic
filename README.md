# Claudio — 个人 AI 音乐电台

本地 Hub + Vue PWA + 网易云 + DeepSeek。

## 快速开始

```bash
pnpm install
cp .env.example .env   # 填写 LLM_API_KEY
docker compose up -d   # music-api :3001

# 终端 1
pnpm --filter hub dev

# 终端 2
pnpm --filter pwa dev
```

1. 浏览器打开 `http://127.0.0.1:5173/settings`，填入 Hub 启动日志里的 `LOCAL_TOKEN`
2. 扫码登录网易云 API：`http://127.0.0.1:3001/qrlogin`（见 NeteaseCloudMusicApi 文档）
3. 同步歌单：`curl -X POST http://127.0.0.1:3000/api/playlists/sync -H "X-Local-Token: YOUR_TOKEN"`
4. 打开 Player，点击「开始收听」，聊天换歌

## 结构

- `apps/hub` — Fastify BFF，播放状态单一真相源
- `apps/pwa` — Vue 3 PWA
- `packages/shared` — 类型与 Zod
- `packages/music-provider` — 网易云
- `packages/track-pool` — 候选池防幻觉
- `packages/llm-adapter` — DeepSeek + 消息规范化

## 测试

```bash
pnpm test:p0
```
