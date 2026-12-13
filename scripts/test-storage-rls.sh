#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PG_BIN="/opt/homebrew/opt/postgresql@17/bin"
if [ ! -x "$PG_BIN/initdb" ]; then
  PG_BIN="$(dirname "$(command -v psql)")"
fi

TMP_PG_DIR="$(mktemp -d /tmp/quintech-pg-storage.XXXXXX)"
PG_PORT="55443"

cleanup() {
  "$PG_BIN/pg_ctl" -D "$TMP_PG_DIR" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$TMP_PG_DIR"
}
trap cleanup EXIT

"$PG_BIN/initdb" -D "$TMP_PG_DIR" -U postgres -A trust >/dev/null
"$PG_BIN/pg_ctl" -D "$TMP_PG_DIR" -l "$TMP_PG_DIR/postgres.log" -o "-p $PG_PORT -k $TMP_PG_DIR" start >/dev/null

PSQL="$PG_BIN/psql -h $TMP_PG_DIR -p $PG_PORT -U postgres -v ON_ERROR_STOP=1"

$PSQL -f "$ROOT_DIR/scripts/pg-test-shim.sql" >/dev/null

for f in "$ROOT_DIR"/supabase/migrations/*.sql; do
  echo "Applying migration: $(basename "$f")"
  $PSQL -f "$f" >/dev/null
done

$PSQL <<'SQL'
insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'usera@quintech.test'),
  ('22222222-2222-2222-2222-222222222222', 'userb@quintech.test');

-- Verify all 3 buckets are strictly private
do $$
declare
  v_public_count int;
begin
  select count(*) into v_public_count
  from storage.buckets
  where id in ('generated-documents', 'generated-images', 'uploaded-documents')
    and public = true;
  if v_public_count <> 0 then
    raise exception 'FAIL: Found public quintech bucket!';
  end if;
end $$;

insert into storage.objects (bucket_id, name, owner)
values
  ('generated-documents', '11111111-1111-1111-1111-111111111111/uuid1-report.pdf', '11111111-1111-1111-1111-111111111111'),
  ('generated-documents', '22222222-2222-2222-2222-222222222222/uuid2-secret.pdf', '22222222-2222-2222-2222-222222222222');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

do $$
declare
  v_count int;
  v_deleted int;
begin
  -- User A can only see User A's folder
  select count(*) into v_count from storage.objects;
  if v_count <> 1 then
    raise exception 'FAIL: Expected 1 visible storage object for User A, got %', v_count;
  end if;

  -- User A CANNOT upload into User B's folder
  begin
    insert into storage.objects (bucket_id, name, owner)
    values ('generated-documents', '22222222-2222-2222-2222-222222222222/evil.pdf', '11111111-1111-1111-1111-111111111111');
    raise exception 'FAIL: User A uploaded into User B folder!';
  exception when insufficient_privilege or others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  -- User A CANNOT delete User B's object
  delete from storage.objects where name like '22222222-2222-2222-2222-222222222222/%';
  get diagnostics v_deleted = row_count;
  if v_deleted <> 0 then
    raise exception 'FAIL: User A deleted User B storage object!';
  end if;
end $$;

commit;
\echo 'ALL M6 STORAGE RLS & PRIVATE BUCKET TESTS PASSED'
SQL
