#!/bin/zsh
# 双击运行：在本机预览主页（http://localhost:8742/）
# 关闭终端窗口即停止服务。数据改完保存，刷新浏览器即可看到变化。

cd "$(dirname "$0")" || exit 1
PORT=8742

if lsof -i :$PORT >/dev/null 2>&1; then
  echo "端口 $PORT 已被占用（预览服务可能已在运行），直接打开页面…"
  open "http://localhost:$PORT/"
  exit 0
fi

python3 -m http.server $PORT --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER_PID=$!
sleep 1
open "http://localhost:$PORT/"
echo "预览服务已启动：http://localhost:$PORT/"
echo "改完 data/ 下的文件，回到浏览器刷新即可；按 Ctrl+C 或关闭本窗口停止。"
wait $SERVER_PID
