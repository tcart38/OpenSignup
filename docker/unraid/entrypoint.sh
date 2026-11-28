#!/bin/sh
# Starts OpenSignup in one container. Runs as root only to set up /data and
# the bundled Postgres, then runs the app and worker as `signup`.
set -eu

DATA=/data
mkdir -p "$DATA"

fail() { echo "opensignup: $*" >&2; exit 1; }
# On a failed start, wait before exiting: Docker restarts the container at
# once, and a tight restart loop closes Unraid's log window before the error
# can be read.
trap 'rc=$?; if [ "$rc" -ne 0 ]; then echo "opensignup: stopped with an error (above). Waiting 60s before exiting so you can read the log." >&2; sleep 60; fi' EXIT

# --- Settings ----------------------------------------------------------------
# A blank field in a template must not stop the container: Unraid restarts it
# over and over and the log window closes before anyone can read why. Each
# missing setting gets a working default and a warning in the log instead.
warn() { echo "opensignup: WARNING: $*" >&2; }

first_organizer="$(printf '%s' "${ORGANIZER_EMAILS:-}" | cut -d, -f1 | tr -d ' ')"
case "$first_organizer" in *@*.*) ;; *) first_organizer="" ;; esac

if [ -z "${NEXT_PUBLIC_APP_URL:-}" ]; then
  export NEXT_PUBLIC_APP_URL="http://localhost:${PORT}"
  warn "Public URL (NEXT_PUBLIC_APP_URL) is blank, using $NEXT_PUBLIC_APP_URL. Sign-in and share links will be wrong until you set it."
fi
if [ -z "${NEXT_PUBLIC_SUPPORT_EMAIL:-}" ]; then
  export NEXT_PUBLIC_SUPPORT_EMAIL="${first_organizer:-${SMTP_USER:-contact@example.com}}"
  warn "Contact email (NEXT_PUBLIC_SUPPORT_EMAIL) is blank, showing $NEXT_PUBLIC_SUPPORT_EMAIL in the footer."
fi
if [ -z "${NEXT_PUBLIC_GOVERNING_LAW:-}" ]; then
  export NEXT_PUBLIC_GOVERNING_LAW="the jurisdiction where the operator is based"
  warn "Governing law (NEXT_PUBLIC_GOVERNING_LAW) is blank, using a generic phrase on the terms page."
fi
if [ -z "${ORGANIZER_EMAILS:-}" ]; then
  warn "Organizer emails (ORGANIZER_EMAILS) is blank: anyone who can reach this site can make an organizer account."
fi
export NEXT_PUBLIC_SOURCE_URL="${NEXT_PUBLIC_SOURCE_URL:-https://github.com/tcart38/OpenSignup}"
export NEXT_PUBLIC_INSTANCE_NAME="${NEXT_PUBLIC_INSTANCE_NAME:-OpenSignup}"
# The app checks sign-in callbacks against AUTH_URL; it is the same address.
export AUTH_URL="${AUTH_URL:-$NEXT_PUBLIC_APP_URL}"

# Email: settings that can't send would stop the app, so fall back to printing
# emails in this log and say what's missing.
export EMAIL_TRANSPORT="${EMAIL_TRANSPORT:-console}"
case "$EMAIL_TRANSPORT" in
  smtp)
    if [ -z "${SMTP_HOST:-}" ]; then
      warn "Email transport is smtp but SMTP host is blank. Emails go to this log instead, so nobody can sign in by email."
      export EMAIL_TRANSPORT=console
    fi
    export SMTP_PORT="${SMTP_PORT:-587}"
    if [ -n "${SMTP_USER:-}" ] && [ -z "${SMTP_PASSWORD:-}" ]; then
      warn "SMTP user is set but SMTP password is blank. Emails go to this log instead."
      export EMAIL_TRANSPORT=console
    elif [ -z "${SMTP_USER:-}" ] && [ -n "${SMTP_PASSWORD:-}" ]; then
      warn "SMTP password is set but SMTP user is blank. Emails go to this log instead."
      export EMAIL_TRANSPORT=console
    fi
    ;;
  resend)
    if [ -z "${RESEND_API_KEY:-}" ]; then
      warn "Email transport is resend but the Resend API key is blank. Emails go to this log instead."
      export EMAIL_TRANSPORT=console
    fi
    ;;
  console) warn "Email transport is console: emails are printed in this log, not sent." ;;
  *)
    warn "Email transport '$EMAIL_TRANSPORT' isn't smtp, resend or console. Emails go to this log instead."
    export EMAIL_TRANSPORT=console
    ;;
esac
# Gmail and most providers only send from the account's own address.
if [ -z "${EMAIL_FROM:-}" ]; then
  from_addr="${SMTP_USER:-$NEXT_PUBLIC_SUPPORT_EMAIL}"
  case "$from_addr" in *@*) ;; *) from_addr="$NEXT_PUBLIC_SUPPORT_EMAIL" ;; esac
  export EMAIL_FROM="$NEXT_PUBLIC_INSTANCE_NAME <$from_addr>"
fi
case "${DEFAULT_LOCALE:-}" in
  ''|en|sv) ;;
  *) warn "Language '$DEFAULT_LOCALE' isn't en or sv, ignoring it."; unset DEFAULT_LOCALE ;;
esac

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
