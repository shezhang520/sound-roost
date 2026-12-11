#!/bin/sh
set -eu
umask 077
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
FOREGROUND=0
RESET=0
for ARG in "$@"; do
	case "$ARG" in --foreground) FOREGROUND=1 ;; --reset-admin) RESET=1 ;; *)
		echo '用法: sh start.sh [--foreground] [--reset-admin]'
		exit 1
		;;
	esac
done
[ "$(uname -s)" = Linux ] || {
	echo '这个启动包需要 Linux。'
	exit 1
}
case "$(uname -m)" in x86_64)
	ARCH=x64
	SHA=6c172a9ab6718f7b801fb5a7bd486af2ee5e32758086a04b84fcce2aa77095e6
	;;
aarch64 | arm64)
	ARCH=arm64
	SHA=dbabf7a1cbf947e6059ffad2c27b80041db97dea1e553b62afdee7f13fca336e
	;;
*)
	echo '支持 x86_64 / ARM64，当前架构不支持。'
	exit 1
	;;
esac
NODE="$ROOT/.runtime/node-v24.22.1-linux-$ARCH/bin/node"
if [ "$RESET" = 0 ] && [ -x "$NODE" ] && [ -f "$ROOT/.run/watch.json" ]; then
	if TONGPIN_LINUX_ROOT="$ROOT" "$NODE" "$ROOT/runtime/manage.cjs" check >/dev/null 2>&1; then
		TONGPIN_LINUX_ROOT="$ROOT" "$NODE" "$ROOT/runtime/manage.cjs" status
		exit 0
	fi
fi
for DIR in .runtime .cache .run logs mainserver pindao plugins files; do
	[ ! -L "$ROOT/$DIR" ] || {
		echo "目录不能是链接: $DIR"
		exit 1
	}
	mkdir -p "$ROOT/$DIR"
done
if [ "$(id -u)" = 0 ]; then
	if ! id tongpin >/dev/null 2>&1; then useradd --system --user-group --no-create-home --shell /usr/sbin/nologin tongpin; fi
	[ "$(id -u tongpin)" != 0 ] || {
		echo 'tongpin 服务用户不能是 root。'
		exit 1
	}
	chmod a+rx "$ROOT" "$ROOT/runtime" "$ROOT/.runtime"
	TRUSTED=1
	CHECK="$ROOT"
	while :; do
		if [ "$(stat -c '%u' "$CHECK")" != 0 ] || [ -n "$(find "$CHECK" -maxdepth 0 -perm /022 -print)" ]; then
			TRUSTED=0
			break
		fi
		[ "$CHECK" = / ] && break
		CHECK=$(dirname -- "$CHECK")
	done
	if [ "$TRUSTED" = 0 ] || ! runuser -u tongpin -- test -r "$ROOT/runtime/server.cjs"; then
		if [ ! -e /opt/tongpin ] && [ ! -f "$ROOT/mainserver/.tongpin-linux.json" ]; then
			mkdir -p /opt/tongpin
			cp -a "$ROOT/." /opt/tongpin/
			chmod 755 /opt/tongpin
			echo '当前目录不允许普通用户访问，已复制到 /opt/tongpin；之后请使用该目录。'
			exec /bin/sh /opt/tongpin/start.sh "$@"
		fi
		echo '普通服务用户无法读取当前路径。请把完整目录放在 /opt/tongpin 或 /srv/tongpin。'
		exit 1
	fi
fi
if [ "$(id -u)" = 0 ]; then
	for DIR in runtime music-extension .runtime; do
		[ ! -L "$ROOT/$DIR" ] || {
			echo "程序目录不能是链接: $DIR"
			exit 1
		}
		chown -R -h root:root "$ROOT/$DIR"
		chmod -R a+rX,go-w "$ROOT/$DIR"
	done
	for FILE in start.sh stop.sh restart.sh install-deps.sh; do
		chown root:root "$ROOT/$FILE"
		chmod 755 "$ROOT/$FILE"
	done
fi
NODE="$ROOT/.runtime/node-v24.22.1-linux-$ARCH/bin/node"
if [ ! -x "$NODE" ]; then
	if ! command -v curl >/dev/null 2>&1 || ! command -v xz >/dev/null 2>&1; then
		if [ "$(id -u)" = 0 ] && command -v apt-get >/dev/null 2>&1; then
			apt-get update
			apt-get install -y curl xz-utils ca-certificates
		else
			echo '请先安装 curl、xz-utils、ca-certificates。'
			exit 1
		fi
	fi
	ARCHIVE="$ROOT/.runtime/node-download-$$.tar.xz"
	trap 'rm -f -- "$ARCHIVE"' EXIT HUP INT TERM
	echo '首次启动：从 Node.js 官方下载固定版本运行环境，并验证 SHA256…'
	curl --proto '=https' --tlsv1.2 -fL --retry 2 "https://nodejs.org/dist/v24.22.1/node-v24.22.1-linux-$ARCH.tar.xz" -o "$ARCHIVE"
	printf '%s  %s\n' "$SHA" "$ARCHIVE" | sha256sum -c -
	tar -xJf "$ARCHIVE" -C "$ROOT/.runtime"
	rm -f -- "$ARCHIVE"
	trap - EXIT HUP INT TERM
fi
if [ ! -f "$ROOT/.runtime/node-v24.22.1-linux-$ARCH/.tongpin-component.json" ]; then
	"$NODE" -e 'require("fs").writeFileSync(process.argv[1],JSON.stringify({format:"tongpin-node-v1",version:"24.22.1"}),{mode:0o644})' "$ROOT/.runtime/node-v24.22.1-linux-$ARCH/.tongpin-component.json"
fi
export TONGPIN_LINUX_ROOT="$ROOT" PLAYWRIGHT_BROWSERS_PATH="$ROOT/.runtime/browsers"
if [ ! -f "$ROOT/.runtime/deps-v1.0.1-ready" ]; then
	echo '首次准备浏览器、Python 终端和音乐组件，可能需要几分钟及系统安装权限。'
	if [ "$(id -u)" = 0 ]; then
		/bin/sh "$ROOT/install-deps.sh" "$NODE"
	elif command -v sudo >/dev/null 2>&1; then
		sudo /bin/sh "$ROOT/install-deps.sh" "$NODE"
	else
		echo '请由管理员运行 install-deps.sh 安装依赖，再运行 start.sh。'
		exit 1
	fi
fi
if [ "$(id -u)" = 0 ]; then
	chmod -R a+rX "$ROOT/.runtime"
	for DIR in .cache .run logs mainserver pindao plugins files; do
		if [ "$(stat -c '%u' "$ROOT/$DIR")" != "$(id -u tongpin)" ]; then chown -R -h tongpin:tongpin "$ROOT/$DIR"; fi
		chmod 700 "$ROOT/$DIR"
	done
fi
if "$NODE" "$ROOT/runtime/manage.cjs" check >/dev/null 2>&1; then
	if [ "$RESET" = 1 ]; then "$NODE" "$ROOT/runtime/manage.cjs" stop; else
		"$NODE" "$ROOT/runtime/manage.cjs" status
		exit 0
	fi
fi
echo '正在自检终端、音乐组件和浏览器沙箱…'
if [ "$(id -u)" = 0 ]; then
	runuser -u tongpin -- env HOME="$ROOT/mainserver" XDG_CACHE_HOME="$ROOT/.cache/xdg" XDG_CONFIG_HOME="$ROOT/mainserver/browser-config" TONGPIN_LINUX_ROOT="$ROOT" PLAYWRIGHT_BROWSERS_PATH="$PLAYWRIGHT_BROWSERS_PATH" "$NODE" "$ROOT/runtime/check.cjs"
else
	"$NODE" "$ROOT/runtime/check.cjs"
fi
rm -f -- "$ROOT/.run/error.txt"
export TONGPIN_RESET_ADMIN="$RESET" TONGPIN_FOREGROUND="$FOREGROUND"
if [ "$(id -u)" = 0 ]; then
	if [ "$FOREGROUND" = 1 ]; then
		runuser -u tongpin -- env TONGPIN_LINUX_ROOT="$ROOT" PLAYWRIGHT_BROWSERS_PATH="$PLAYWRIGHT_BROWSERS_PATH" HOME="$ROOT/mainserver" XDG_CACHE_HOME="$ROOT/.cache/xdg" XDG_CONFIG_HOME="$ROOT/mainserver/browser-config" TONGPIN_RESET_ADMIN="$RESET" TONGPIN_FOREGROUND=1 "$NODE" "$ROOT/runtime/watch.cjs" &
	else nohup runuser -u tongpin -- env TONGPIN_LINUX_ROOT="$ROOT" PLAYWRIGHT_BROWSERS_PATH="$PLAYWRIGHT_BROWSERS_PATH" HOME="$ROOT/mainserver" XDG_CACHE_HOME="$ROOT/.cache/xdg" XDG_CONFIG_HOME="$ROOT/mainserver/browser-config" TONGPIN_RESET_ADMIN="$RESET" "$NODE" "$ROOT/runtime/watch.cjs" </dev/null >/dev/null 2>&1 & fi
else
	if [ "$FOREGROUND" = 1 ]; then
		"$NODE" "$ROOT/runtime/watch.cjs" &
	else nohup "$NODE" "$ROOT/runtime/watch.cjs" </dev/null >/dev/null 2>&1 & fi
fi
WATCH_PID=$!
COUNT=0
while [ "$COUNT" -lt 60 ]; do
	if [ -f "$ROOT/.run/error.txt" ]; then
		cat "$ROOT/.run/error.txt"
		exit 1
	fi
	if [ -f "$ROOT/.run/status.json" ]; then
		"$NODE" "$ROOT/runtime/manage.cjs" status
		break
	fi
	COUNT=$((COUNT + 1))
	sleep 1
done
if [ "$COUNT" -ge 60 ]; then
	echo '启动尚未完成，请查看 logs/server.log。'
	exit 1
fi
if [ "$FOREGROUND" = 1 ]; then
	trap '"$NODE" "$ROOT/runtime/manage.cjs" stop' HUP INT TERM
	wait "$WATCH_PID"
fi
