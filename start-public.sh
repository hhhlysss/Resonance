#!/bin/bash
# 心聲琴行 — 本機啟動 + 公網隧道（有網路即可用其他裝置開啟）
set -e
cd "$(dirname "$0")"
PORT=8080

echo "🎹 啟動心聲琴行..."
python3 -m pip install -r requirements.txt -q

# 背景啟動 Flask（監聽所有網卡）
python3 app.py &
APP_PID=$!
sleep 2

cleanup() {
  kill $APP_PID 2>/dev/null || true
  kill $TUNNEL_PID 2>/dev/null || true
}
trap cleanup EXIT

echo ""
echo "🌍 建立公網隧道（約需數秒）..."
echo "   其他裝置用印出的 https://xxxx.loca.lt 網址即可開啟"
echo "   （首次開啟網頁若出現提示，按 Continue 即可）"
echo ""

# 使用 localtunnel（免註冊）
npx --yes localtunnel --port "$PORT" &
TUNNEL_PID=$!

wait
