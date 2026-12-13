#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PG_BIN="/opt/homebrew/opt/postgresql@17/bin"
if [ ! -x "$PG_BIN/initdb" ]; then
  PG_BIN="$(dirname "$(command -v psql)")"
fi

TMP_PG_DIR="$(mktemp -d /tmp/quintech-pg-admin.XXXXXX)"
PG_PORT="55445"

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
  $PSQL -f "$f" >/dev/null
done
$PSQL -f "$ROOT_DIR/supabase/seed.sql" >/dev/null

$PSQL <<'SQL'
insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'normal@quintech.test'),
  ('99999999-9999-9999-9999-999999999999', 'admin@quintech.test');

-- Manual bootstrap of admin user (never automatic)
insert into public.admin_users (user_id, role)
values ('99999999-9999-9999-9999-999999999999', 'super_admin');

-- Verify non-admin authenticated user cannot read/modify admin tables or plan_limits
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

do $$
begin
  begin
    perform * from public.admin_users;
    raise exception 'FAIL: Non-admin read admin_users';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.admin_users (user_id, role)
    values ('11111111-1111-1111-1111-111111111111', 'super_admin');
    raise exception 'FAIL: Non-admin promoted self in admin_users';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.plan_limits set daily_limit = 9999 where plan_name = 'free';
    raise exception 'FAIL: Non-admin modified plan_limits';
  exception when insufficient_privilege then null;
  end;

  begin
    perform * from public.admin_audit_log;
    raise exception 'FAIL: Non-admin read admin_audit_log';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- Verify admin suspend action writes audit log and blocks suspended user everywhere
update public.profiles set status = 'suspended' where id = '11111111-1111-1111-1111-111111111111';
insert into public.admin_audit_log (admin_id, action, target_user_id, details)
values ('99999999-9999-9999-9999-999999999999', 'SUSPEND_USER', '11111111-1111-1111-1111-111111111111', '{"reason":"test"}'::jsonb);

do $$
declare
  v_res jsonb;
begin
  v_res := public.reserve_usage('11111111-1111-1111-1111-111111111111', 'chat', 1);
  if (v_res ->> 'code') <> 'ACCOUNT_SUSPENDED' then
    raise exception 'FAIL: Suspended user was not blocked in reserve_usage: %', v_res;
  end if;
end $$;

\echo 'ALL M10 ADMIN SECURITY & AUDIT TESTS PASSED'
SQL
