#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PG_BIN="/opt/homebrew/opt/postgresql@17/bin"
if [ ! -x "$PG_BIN/initdb" ]; then
  PG_BIN="$(dirname "$(command -v psql)")"
fi

TMP_PG_DIR="$(mktemp -d /tmp/quintech-pg-quota.XXXXXX)"
PG_PORT="55441"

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

# Seed test user on free plan (chat daily_limit = 20, monthly_limit = 300)
$PSQL <<'SQL'
insert into auth.users (id, email, raw_user_meta_data)
values ('11111111-1111-1111-1111-111111111111', 'quota@quintech.test', '{"full_name":"Quota Tester"}');

-- Verify authenticated cannot call SECURITY DEFINER quota RPCs directly
do $$
begin
  set local role authenticated;
  begin
    perform public.reserve_usage('11111111-1111-1111-1111-111111111111', 'chat', 1);
    raise exception 'FAIL: authenticated role called reserve_usage directly';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.check_burst_rate_limit('test', 5, 60000);
    raise exception 'FAIL: authenticated role called check_burst_rate_limit directly';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

-- Reserve 19 of 20 daily chat units, leaving exactly 1 slot remaining at boundary
select public.reserve_usage('11111111-1111-1111-1111-111111111111', 'chat', 19);
SQL

# Fire 5 concurrent parallel reserve_usage calls at the 19/20 boundary!
echo "Firing 5 parallel reserve_usage calls at 19/20 daily limit boundary..."
RESULTS_FILE="$TMP_PG_DIR/concurrent_results.txt"
for i in 1 2 3 4 5; do
  $PSQL -t -A -c "select (public.reserve_usage('11111111-1111-1111-1111-111111111111', 'chat', 1) ->> 'allowed');" >> "$RESULTS_FILE" &
done
wait

ALLOWED_COUNT=$(grep -c '^true$' "$RESULTS_FILE" || true)
DENIED_COUNT=$(grep -c '^false$' "$RESULTS_FILE" || true)
echo "Concurrent boundary result -> allowed=$ALLOWED_COUNT, rejected=$DENIED_COUNT"

if [ "$ALLOWED_COUNT" -ne 1 ] || [ "$DENIED_COUNT" -ne 4 ]; then
  echo "FAIL: Expected exactly 1 allowed and 4 rejected at boundary!"
  cat "$RESULTS_FILE"
  exit 1
fi

# Verify counter invariants, commit/release idempotency, suspension, monthly limit, and burst rate limiter
$PSQL <<'SQL'
do $$
declare
  v_used int;
  v_reserved int;
  v_res_id uuid;
  v_commit jsonb;
  v_dup_commit jsonb;
  v_rel_res jsonb;
  v_rel_id uuid;
  v_release jsonb;
  v_dup_release jsonb;
  v_susp jsonb;
  v_burst jsonb;
  v_pptx1 jsonb;
  v_pptx2 jsonb;
begin
  select used, reserved into v_used, v_reserved
  from public.usage_counters
  where user_id = '11111111-1111-1111-1111-111111111111' and feature = 'chat' and period_type = 'day';

  if v_used <> 0 or v_reserved <> 20 then
    raise exception 'FAIL: Expected day counter used=0, reserved=20, got used=%, reserved=%', v_used, v_reserved;
  end if;

  -- Commit the 1-unit reservation and ensure duplicate commit is ignored
  select id into v_res_id from public.usage_reservations
  where user_id = '11111111-1111-1111-1111-111111111111' and units = 1 and status = 'reserved' limit 1;

  v_commit := public.commit_usage(v_res_id, 'nvidia', 'nvidia/nemotron-3-ultra-550b-a55b', 120, 240);
  if (v_commit ->> 'ok')::boolean is not true then
    raise exception 'FAIL: commit_usage failed: %', v_commit;
  end if;

  v_dup_commit := public.commit_usage(v_res_id, 'nvidia', 'nvidia/nemotron-3-ultra-550b-a55b', 120, 240);
  if (v_dup_commit ->> 'ok')::boolean is not false then
    raise exception 'FAIL: duplicate commit_usage should have returned ok=false';
  end if;

  select used, reserved into v_used, v_reserved
  from public.usage_counters
  where user_id = '11111111-1111-1111-1111-111111111111' and feature = 'chat' and period_type = 'day';
  if v_used <> 1 or v_reserved <> 19 then
    raise exception 'FAIL: After commit expected used=1, reserved=19, got used=%, reserved=%', v_used, v_reserved;
  end if;

  -- Release the 19-unit reservation and ensure duplicate release is ignored
  select id into v_rel_id from public.usage_reservations
  where user_id = '11111111-1111-1111-1111-111111111111' and units = 19 and status = 'reserved' limit 1;

  v_release := public.release_usage(v_rel_id, 'nvidia', 'nvidia/nemotron-3-ultra-550b-a55b', 'UPSTREAM_ERROR', 'refunded');
  if (v_release ->> 'ok')::boolean is not true then
    raise exception 'FAIL: release_usage failed: %', v_release;
  end if;

  v_dup_release := public.release_usage(v_rel_id, 'nvidia', 'nvidia/nemotron-3-ultra-550b-a55b', 'UPSTREAM_ERROR', 'refunded');
  if (v_dup_release ->> 'ok')::boolean is not false then
    raise exception 'FAIL: duplicate release_usage should have returned ok=false';
  end if;

  select used, reserved into v_used, v_reserved
  from public.usage_counters
  where user_id = '11111111-1111-1111-1111-111111111111' and feature = 'chat' and period_type = 'day';
  if v_used <> 1 or v_reserved <> 0 then
    raise exception 'FAIL: After release expected used=1, reserved=0, got used=%, reserved=%', v_used, v_reserved;
  end if;

  -- Test monthly limit enforcement (temporarily lower free pptx monthly_limit=1 while daily_limit=5)
  update public.plan_limits set daily_limit = 5, monthly_limit = 1 where plan_name = 'free' and feature = 'pptx';
  v_pptx1 := public.reserve_usage('11111111-1111-1111-1111-111111111111', 'pptx', 1);
  if (v_pptx1 ->> 'allowed')::boolean is not true then
    raise exception 'FAIL: First pptx reservation should succeed: %', v_pptx1;
  end if;
  v_pptx2 := public.reserve_usage('11111111-1111-1111-1111-111111111111', 'pptx', 1);
  if (v_pptx2 ->> 'code') <> 'MONTHLY_LIMIT_EXCEEDED' then
    raise exception 'FAIL: Expected MONTHLY_LIMIT_EXCEEDED, got %', v_pptx2;
  end if;

  -- Test suspended account rejection
  update public.profiles set status = 'suspended' where id = '11111111-1111-1111-1111-111111111111';
  v_susp := public.reserve_usage('11111111-1111-1111-1111-111111111111', 'chat', 1);
  if (v_susp ->> 'code') <> 'ACCOUNT_SUSPENDED' then
    raise exception 'FAIL: Expected ACCOUNT_SUSPENDED, got %', v_susp;
  end if;

  -- Test durable burst rate limiter (max=2 in 60s)
  perform public.check_burst_rate_limit('chat:ip:127.0.0.1', 2, 60000);
  perform public.check_burst_rate_limit('chat:ip:127.0.0.1', 2, 60000);
  v_burst := public.check_burst_rate_limit('chat:ip:127.0.0.1', 2, 60000);
  if (v_burst ->> 'allowed')::boolean is not false then
    raise exception 'FAIL: 3rd burst request should be rejected: %', v_burst;
  end if;
end $$;

\echo 'ALL M4 ATOMIC QUOTA, CONCURRENCY, REFUND & BURST RATE LIMIT TESTS PASSED'
SQL
