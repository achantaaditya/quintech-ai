#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PG_BIN="/opt/homebrew/opt/postgresql@17/bin"
if [ ! -x "$PG_BIN/initdb" ]; then
  PG_BIN="$(dirname "$(command -v psql)")"
fi

TMP_PG_DIR="$(mktemp -d /tmp/quintech-pg-rls.XXXXXX)"
PG_PORT="55439"

cleanup() {
  "$PG_BIN/pg_ctl" -D "$TMP_PG_DIR" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$TMP_PG_DIR"
}
trap cleanup EXIT

"$PG_BIN/initdb" -D "$TMP_PG_DIR" -U postgres -A trust >/dev/null
"$PG_BIN/pg_ctl" -D "$TMP_PG_DIR" -l "$TMP_PG_DIR/postgres.log" -o "-p $PG_PORT -k $TMP_PG_DIR" start >/dev/null

PSQL="$PG_BIN/psql -h $TMP_PG_DIR -p $PG_PORT -U postgres -v ON_ERROR_STOP=1"

# Create Supabase auth/storage shim for isolated local Postgres testing
$PSQL -f "$ROOT_DIR/scripts/pg-test-shim.sql" >/dev/null

for f in "$ROOT_DIR"/supabase/migrations/*.sql; do
  echo "Applying migration: $(basename "$f")"
  $PSQL -f "$f" >/dev/null
done

echo "Applying seed: seed.sql"
$PSQL -f "$ROOT_DIR/supabase/seed.sql" >/dev/null

echo "Running RLS isolation suite..."
$PSQL -f "$ROOT_DIR/tests/rls_isolation_test.sql"
