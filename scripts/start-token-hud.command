#!/usr/bin/env bash
# 乐聚互动 · LeParty — Build in Public 实时 Token HUD 启动脚本
# 默认启动本仓库内置版；设置环境变量 XTOOL_HUD 可改用外部多项目看板

set -e
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
XTOOL_HUD="${XTOOL_HUD:-}"  # 可选：外部多项目看板 server.mjs 的路径
LOCAL_HUD="$REPO_DIR/tools/token-hud/server.mjs"
PORT="${HUD_PORT:-33339}"

if ! command -v node >/dev/null 2>&1; then
  echo "❌ 未找到 node，请确认已安装 Node.js。"
  exit 1
fi

EXISTING_PIDS="$(lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null || true)"
if [ -n "$EXISTING_PIDS" ]; then
  echo "🔄 检测到端口 $PORT 已有旧进程 ($EXISTING_PIDS)，正在平滑重启..."
  kill $EXISTING_PIDS 2>/dev/null || true
  sleep 0.6
fi

if [ -n "$XTOOL_HUD" ] && [ -f "$XTOOL_HUD" ]; then
  echo "🚀 正在启动 xLive 多项目看板（按 Ctrl+C 可随时停止）..."
  exec node "$XTOOL_HUD"
else
  echo "🚀 正在启动本地 Token HUD（按 Ctrl+C 可随时停止）..."
  exec node "$LOCAL_HUD"
fi
