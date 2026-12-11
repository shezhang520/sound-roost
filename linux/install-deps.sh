#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
[ "$(id -u)" = 0 ] || {
	echo '请使用 sudo sh install-deps.sh 或 root 安装系统组件。'
	exit 1
}
NODE=${1:-}
if [ -z "$NODE" ]; then
	case "$(uname -m)" in x86_64) ARCH=x64 ;; aarch64 | arm64) ARCH=arm64 ;; *) exit 1 ;; esac
	NODE="$ROOT/.runtime/node-v24.22.1-linux-$ARCH/bin/node"
fi
[ -x "$NODE" ] || {
	echo '请先运行 start.sh 下载 Node.js。'
	exit 1
}
command -v apt-get >/dev/null 2>&1 || {
	echo '自动安装面向 Ubuntu 22.04/24.04 与 Debian 12/13；其他发行版需自行安装 Chromium 依赖、Python3 和 FFmpeg。'
	exit 1
}
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y python3 procps ffmpeg curl xz-utils ca-certificates
export PLAYWRIGHT_BROWSERS_PATH="$ROOT/.runtime/browsers"
"$NODE" "$ROOT/runtime/node_modules/playwright-core/cli.js" install --with-deps --no-shell chromium
if command -v apparmor_parser >/dev/null 2>&1; then python3 "$ROOT/runtime/configure-apparmor.py" "$PLAYWRIGHT_BROWSERS_PATH"; fi
printf '%s\n' '1.0.1' >"$ROOT/.runtime/deps-v1.0.1-ready"
echo '组件已安装。YouTube、Spotify 等可选服务仍需相应工具与账号配置。'
