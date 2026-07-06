#!/usr/bin/env bash
# Claudio 一键本地部署脚本
# 用法：bash .cursor/scripts/deploy.sh [--stop]
#
# 做的事情：
#   1. 检查 node / pnpm / docker(colima) 是否就绪，缺失则给出安装提示
#   2. 启动 Colima（如未运行）并 docker compose up -d 拉起网易云 music-api 容器
#   3. 若 .env 不存在则从 .env.example 复制一份
#   4. pnpm install 安装依赖
#   5. 后台启动 Server 与 Web 的 dev 服务，日志写入 .cursor/scripts/logs/
#   6. 打印访问地址与 LOCAL_TOKEN，方便直接填入 Web 设置页
#
# 加 --stop 参数可以一键停止 Server / Web 进程（Colima 容器不会自动停，保留缓存的登录态）

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
LOG_DIR="$ROOT_DIR/.cursor/scripts/logs"
PID_DIR="$ROOT_DIR/.cursor/scripts/pids"
mkdir -p "$LOG_DIR" "$PID_DIR"

SERVER_PORT="${PORT:-3000}"
WEB_PORT=5173

log()  { printf '\033[1;34m[deploy]\033[0m %s\n' "$1"; }
warn() { printf '\033[1;33m[deploy]\033[0m %s\n' "$1"; }
err()  { printf '\033[1;31m[deploy]\033[0m %s\n' "$1" >&2; }

stop_all() {
  for name in server web; do
    local pid_file="$PID_DIR/$name.pid"
    if [[ -f "$pid_file" ]]; then
      local pid
      pid="$(cat "$pid_file")"
      if kill -0 "$pid" 2>/dev/null; then
        log "停止 $name (pid $pid)"
        kill "$pid" 2>/dev/null || true
      fi
      rm -f "$pid_file"
    fi
  done
  log "已停止 Server / Web 进程（Docker 容器保持运行，如需一并停止请手动执行 docker compose down）"
}

if [[ "${1:-}" == "--stop" ]]; then
  stop_all
  exit 0
fi

command -v node >/dev/null 2>&1 || { err "未检测到 node，请先安装 Node.js >= 20"; exit 1; }
command -v pnpm >/dev/null 2>&1 || { err "未检测到 pnpm，请先执行: npm install -g pnpm"; exit 1; }
command -v docker >/dev/null 2>&1 || { err "未检测到 docker CLI，请先安装 Docker Desktop 或 Colima"; exit 1; }

log "检查 Docker 运行时..."
if ! docker info >/dev/null 2>&1; then
  if command -v colima >/dev/null 2>&1; then
    log "Colima 未运行，正在启动..."
    colima start
  else
    err "Docker 未运行，且未检测到 Colima，请手动启动 Docker 后重试"
    exit 1
  fi
fi

log "拉起网易云 music-api 容器..."
mkdir -p "$ROOT_DIR/services/music-api/cookie"
[[ -f "$ROOT_DIR/services/music-api/cookie/deviceid.txt" ]] || \
  head -c 16 /dev/urandom | shasum | cut -d' ' -f1 > "$ROOT_DIR/services/music-api/cookie/deviceid.txt"
(cd "$ROOT_DIR" && docker compose up -d)

log "等待 music-api 就绪..."
for i in $(seq 1 20); do
  if curl -sf http://127.0.0.1:3001/login/status >/dev/null 2>&1; then
    log "music-api 已就绪 (http://127.0.0.1:3001)"
    break
  fi
  [[ "$i" -eq 20 ]] && warn "music-api 20 秒内未就绪，稍后可手动检查 docker logs"
  sleep 1
done

if [[ ! -f "$ROOT_DIR/.env" ]]; then
  log "未找到 .env，从 .env.example 复制一份..."
  cp "$ROOT_DIR/.env.example" "$ROOT_DIR/.env"
fi

log "安装依赖 (pnpm install)..."
(cd "$ROOT_DIR" && pnpm install)

port_in_use() {
  lsof -i "TCP:$1" -sTCP:LISTEN >/dev/null 2>&1
}

start_service() {
  local name="$1" filter="$2" port="$3"
  local pid_file="$PID_DIR/$name.pid"
  if [[ -f "$pid_file" ]] && kill -0 "$(cat "$pid_file")" 2>/dev/null; then
    warn "$name 已在运行 (pid $(cat "$pid_file"))，跳过启动"
    return
  fi
  if port_in_use "$port"; then
    warn "端口 $port 已被占用，$name 可能已在别处运行（例如手动执行过 pnpm dev），跳过启动"
    return
  fi
  log "启动 $name (端口 $port)..."
  (cd "$ROOT_DIR" && nohup pnpm --filter "$filter" dev >"$LOG_DIR/$name.log" 2>&1 &
   echo $! >"$pid_file")
}

start_service server server "$SERVER_PORT"
start_service web web "$WEB_PORT"

log "等待 Server 就绪..."
for i in $(seq 1 20); do
  if curl -sf "http://127.0.0.1:$SERVER_PORT/api/now" -o /dev/null -w '%{http_code}' 2>/dev/null | grep -qE '^(200|401)$'; then
    break
  fi
  sleep 1
done

LOCAL_TOKEN="$(grep -m1 '^LOCAL_TOKEN=' "$ROOT_DIR/.env" | cut -d= -f2-)"

echo
log "部署完成 ✅"
echo "  Server:     http://127.0.0.1:$SERVER_PORT"
echo "  Web:        http://localhost:$WEB_PORT"
echo "  music-api:  http://127.0.0.1:3001"
echo "  LOCAL_TOKEN: ${LOCAL_TOKEN:-（.env 中为空，请查看 Server 日志获取自动生成的 token）}"
echo
echo "  日志目录: $LOG_DIR"
echo "  停止服务: bash .cursor/scripts/deploy.sh --stop"
echo
echo "  首次使用：把 LOCAL_TOKEN 填入 Web 设置页 → 扫码登录网易云 → 同步歌单 → 开始收听"
