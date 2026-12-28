#!/bin/sh
# Stop a server started by scripts/serve.sh. Usage: scripts/stop.sh [port]
F="/tmp/logisense-${1:-3000}.pid"; [ -f "$F" ] && kill "$(cat "$F")" 2>/dev/null; rm -f "$F"; true
