# Claudio — 个人 AI 音乐电台

本地 Hub + Vue PWA + 网易云 + DeepSeek。

## 快速开始

```bash
pnpm install
cp .env.example .env   # 填写 LLM_API_KEY
docker compose up -d   # music-api :3001

# 终端 1
pnpm --filter server dev

# 终端 2
pnpm --filter web dev
```

1. **启动 Server**（`pnpm --filter server dev`）后，把 `.env` 里的 `LOCAL_TOKEN` 填进 Web 设置页  
2. **在 Web 设置页**点击「扫码登录」（不要只用 qrlogin.html——cookie 会留在浏览器，Server 读不到）  
3. 登录成功后点击 **「同步歌单」**  
4. 回到 Player 点击「开始收听」

## 结构

- `apps/server` — Fastify BFF（后端），播放状态单一真相源
- `apps/web` — Vue 3 PWA（前端）
- `packages/shared` — 类型与 Zod
- `packages/client-core` — 前端共享 Hub 客户端 / Pinia store
- `packages/music-provider` — 网易云
- `packages/track-pool` — 候选池防幻觉
- `packages/llm-adapter` — DeepSeek + Cursor + 消息规范化

## 测试

```bash
pnpm test:p0
```
