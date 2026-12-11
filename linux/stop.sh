#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
case "$(uname -m)" in x86_64) ARCH=x64 ;; aarch64 | arm64) ARCH=arm64 ;; *) exit 1 ;; esac
export TONGPIN_LINUX_ROOT="$ROOT"
exec "$ROOT/.runtime/node-v24.22.1-linux-$ARCH/bin/node" "$ROOT/runtime/manage.cjs" stop
