#!/bin/sh
# Starts LogiSense inside its container.
set -e
# A line such as "SESSION_HOURS=" in .env means "not set".
for name in $(env | sed -n 's/^\([A-Za-z_][A-Za-z0-9_]*\)=$/\1/p'); do unset "$name"; done

# The database container makes these keys once and keeps them in a private volume.
if [ -z "$DATABASE_URL" ] && [ -z "$POSTGRES_URL" ]; then
  [ -r /keys/database ] || { echo "The database key is missing. Start LogiSense with: docker compose up -d --build" >&2; exit 1; }
  DATABASE_URL="postgres://logisense:$(cat /keys/database)@db:5432/logisense"; export DATABASE_URL
fi
if [ -z "$SESSION_SECRET" ] && [ -r /keys/session ]; then SESSION_SECRET="$(cat /keys/session)"; export SESSION_SECRET; fi
exec "$@"
