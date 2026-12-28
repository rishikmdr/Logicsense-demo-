#!/bin/sh
# Build and run the production server the way Docker does. Usage: scripts/serve.sh [port]. Stop it with the process id it prints.
set -e
cd "$(dirname "$0")/.."
sh scripts/stop.sh "${1:-3000}"
npx next build > /tmp/logisense-build.log 2>&1 || { tail -40 /tmp/logisense-build.log; exit 1; }
rm -rf .next/standalone/public .next/standalone/.next/static
cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
PORT="${1:-3000}" HOSTNAME=0.0.0.0 nohup node .next/standalone/server.js > "/tmp/logisense-${1:-3000}.log" 2>&1 &
echo $! > "/tmp/logisense-${1:-3000}.pid"; cat "/tmp/logisense-${1:-3000}.pid"
