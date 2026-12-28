#!/bin/sh
# Starts Postgres inside its container. On the first start it makes a random password, so none is ever written in the code.
set -e
umask 077
new() { [ -s "/keys/$1" ] || { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "/keys/$1.part"; mv "/keys/$1.part" "/keys/$1"; echo made; }; }
made="$(new database)"; new session > /dev/null
# Readable by Postgres (its own user) and by the app (group 1000), and by nobody else.
chmod 755 /keys; chown postgres:1000 /keys/database /keys/session; chmod 440 /keys/database /keys/session

# If the data was kept but the password was lost, give the database the new one.
if [ -n "$made" ] && [ -s "$PGDATA/PG_VERSION" ]; then
  echo "alter user logisense password '$(cat /keys/database)'" | gosu postgres postgres --single -D "$PGDATA" logisense > /dev/null
fi
exec docker-entrypoint.sh postgres
