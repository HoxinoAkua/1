#!/usr/bin/env sh
# 双师双能型教师认定系统 · macOS / Linux 启动脚本
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "错误：未检测到 Node.js，请先安装 Node.js 18 或更高版本。" >&2
  echo "下载地址：https://nodejs.org/" >&2
  exit 1
fi

exec node server.js "$@"
