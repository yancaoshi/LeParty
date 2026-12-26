#!/usr/bin/env bash
# 停止 乐聚互动 · Build in Public 实时 Token HUD（默认端口 33339）

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
PORT="${HUD_PORT:-33339}"

EXISTING_PIDS="$(lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null || true)"
if [ -z "$EXISTING_PIDS" ]; then
  echo "ℹ️  端口 $PORT 当前没有运行中的 Token HUD 服务。"
  exit 0
fi

echo "🛑 正在停止 Token HUD 进程 ($EXISTING_PIDS)..."
kill $EXISTING_PIDS 2>/dev/null || true
sleep 0.5
echo "✅ Token HUD 已停止。"
