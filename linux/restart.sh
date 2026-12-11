#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
/bin/sh "$ROOT/stop.sh"
exec /bin/sh "$ROOT/start.sh"
