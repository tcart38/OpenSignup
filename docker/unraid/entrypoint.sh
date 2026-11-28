#!/bin/sh
# Starts OpenSignup in one container. Runs as root only to set up /data and
# the bundled Postgres, then runs the app and worker as `signup`.
set -eu

DATA=/data
mkdir -p "$DATA"

fail() { echo "opensignup: $*" >&2; exit 1; }

# --- Required settings -------------------------------------------------------
: "${NEXT_PUBLIC_APP_URL:?Set NEXT_PUBLIC_APP_URL to the address people open, e.g. https://signups.example.org}"
: "${NEXT_PUBLIC_SUPPORT_EMAIL:?Set NEXT_PUBLIC_SUPPORT_EMAIL to a contact address shown in the footer}"
: "${NEXT_PUBLIC_GOVERNING_LAW:?Set NEXT_PUBLIC_GOVERNING_LAW to your jurisdiction, e.g. California, USA}"
export NEXT_PUBLIC_SOURCE_URL="${NEXT_PUBLIC_SOURCE_URL:-https://github.com/richshaw/OpenSignup}"
export NEXT_PUBLIC_INSTANCE_NAME="${NEXT_PUBLIC_INSTANCE_NAME:-OpenSignup}"
# The app checks sign-in callbacks against AUTH_URL; it is the same address.
export AUTH_URL="${AUTH_URL:-$NEXT_PUBLIC_APP_URL}"
export EMAIL_TRANSPORT="${EMAIL_TRANSPORT:-console}"
export EMAIL_FROM="${EMAIL_FROM:-$NEXT_PUBLIC_INSTANCE_NAME <$NEXT_PUBLIC_SUPPORT_EMAIL>}"

# --- AUTH_SECRET: generated once and kept in /data if not given --------------
if [ -z "${AUTH_SECRET:-}" ]; then
  if [ ! -s "$DATA/auth_secret" ]; then
    openssl rand -hex 32 > "$DATA/auth_secret"
    chmod 600 "$DATA/auth_secret"
    echo "opensignup: generated AUTH_SECRET in $DATA/auth_secret"
  fi
  AUTH_SECRET="$(cat "$DATA/auth_secret")"
  export AUTH_SECRET
fi

# --- Database: bundled Postgres unless DATABASE_URL is set -------------------
PG_PID=""
if [ -z "${DATABASE_URL:-}" ]; then
  PGDATA="$DATA/postgres"
  mkdir -p "$PGDATA" /run/postgresql
  chown -R postgres:postgres "$PGDATA" /run/postgresql
  chmod 700 "$PGDATA"
  if [ ! -s "$PGDATA/PG_VERSION" ]; then
    echo "opensignup: creating the database in $PGDATA"
    su-exec postgres initdb -D "$PGDATA" -U postgres --auth-local=trust --auth-host=scram-sha-256 >/dev/null
  fi
  # Listens on the container's loopback only: nothing outside can reach it.
  su-exec postgres postgres -D "$PGDATA" -c listen_addresses=127.0.0.1 -c unix_socket_directories=/run/postgresql &
  PG_PID=$!
  i=0
  until su-exec postgres pg_isready -q -h /run/postgresql; do
    i=$((i + 1)); [ "$i" -gt 60 ] && fail "Postgres did not start"
    sleep 1
  done
  if [ ! -s "$DATA/db_password" ]; then
    openssl rand -hex 24 > "$DATA/db_password"
    chmod 600 "$DATA/db_password"
  fi
  DBPW="$(cat "$DATA/db_password")"
  su-exec postgres psql -q -h /run/postgresql -U postgres -v ON_ERROR_STOP=1 -v pw="$DBPW" <<'SQL'
SELECT 'CREATE ROLE signup LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'signup')\gexec
ALTER ROLE signup PASSWORD :'pw';
SELECT 'CREATE DATABASE signup OWNER signup' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'signup')\gexec
SQL
  export DATABASE_URL="postgres://signup@127.0.0.1:5432/signup"
  export PGPASSWORD="$DBPW"
fi

# --- Fill the build with this container's settings ---------------------------
node /app/fill-public-env.mjs
chown -R signup:signup /app/.next /app/server.js

echo "opensignup: preparing the database"
su-exec signup pnpm exec tsx src/db/migrate.ts

# --- Run the worker and the web app; stop everything if either stops ---------
su-exec signup pnpm worker &
WORKER_PID=$!
su-exec signup node server.js &
WEB_PID=$!

stop() {
  kill -TERM "$WEB_PID" "$WORKER_PID" 2>/dev/null || true
  wait "$WEB_PID" "$WORKER_PID" 2>/dev/null || true
  if [ -n "$PG_PID" ]; then
    kill -INT "$PG_PID" 2>/dev/null || true
    wait "$PG_PID" 2>/dev/null || true
  fi
}
trap 'stop; exit 0' TERM INT

echo "opensignup: running on port ${PORT} as ${NEXT_PUBLIC_APP_URL}"
# Whichever ends first takes the rest down, so Docker restarts the container.
while kill -0 "$WEB_PID" 2>/dev/null && kill -0 "$WORKER_PID" 2>/dev/null; do
  sleep 5
done
echo "opensignup: the web app or the worker stopped; shutting down" >&2
stop
exit 1
