-- ============================================================================
-- Migration 0003: Atomic Quota Reservation RPCs & Durable Burst Rate Limiter
-- All RPCs are SECURITY DEFINER, fixed search_path, executable by service_role only.
-- ============================================================================

-- 1. Usage Reservations Ledger (guarantees idempotent commit/release)
create table if not exists public.usage_reservations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  feature text not null check (feature in ('chat', 'image', 'pdf', 'docx', 'xlsx', 'pptx', 'upload')),
  units integer not null check (units > 0),
  day_start date not null,
  month_start date not null,
  status text not null default 'reserved' check (status in ('reserved', 'committed', 'released')),
  created_at timestamptz not null default now(),
  finalized_at timestamptz
);

create index if not exists idx_usage_reservations_user_status
  on public.usage_reservations (user_id, status, created_at desc);

alter table public.usage_reservations enable row level security;
revoke all on public.usage_reservations from public, anon, authenticated;
grant all on public.usage_reservations to service_role;

-- 2. Durable Burst Rate Limit Buckets (Serverless-safe)
create table if not exists public.rate_limit_buckets (
  bucket_key text primary key,
  count integer not null check (count >= 0),
  reset_at timestamptz not null
);

alter table public.rate_limit_buckets enable row level security;
revoke all on public.rate_limit_buckets from public, anon, authenticated;
grant all on public.rate_limit_buckets to service_role;

-- 3. Atomic reserve_usage(user_id, feature, units)
create or replace function public.reserve_usage(
  p_user_id uuid,
  p_feature text,
  p_units integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_status text;
  v_sub_plan text;
  v_daily_limit integer;
  v_monthly_limit integer;
  v_enabled boolean;
  v_day_start date := (now() at time zone 'utc')::date;
  v_month_start date := date_trunc('month', now() at time zone 'utc')::date;
  v_day_used integer;
  v_day_reserved integer;
  v_month_used integer;
  v_month_reserved integer;
  v_reservation_id uuid;
begin
  if p_units is null or p_units <= 0 then
    return jsonb_build_object(
      'allowed', false,
      'code', 'INVALID_UNITS',
      'message', 'Reservation units must be positive.'
    );
  end if;

  if p_feature not in ('chat', 'image', 'pdf', 'docx', 'xlsx', 'pptx', 'upload') then
    return jsonb_build_object(
      'allowed', false,
      'code', 'INVALID_FEATURE',
      'message', 'Unsupported feature.'
    );
  end if;

  -- Lock profile row to get authoritative plan & account status
  select p.plan, p.status
  into v_plan, v_status
  from public.profiles p
  where p.id = p_user_id
  for share;

  if not found then
    return jsonb_build_object(
      'allowed', false,
      'code', 'PROFILE_NOT_FOUND',
      'message', 'User profile not found.'
    );
  end if;

  if v_status <> 'active' then
    return jsonb_build_object(
      'allowed', false,
      'code', 'ACCOUNT_SUSPENDED',
      'message', 'Your account is suspended. Please contact support.'
    );
  end if;

  -- Prefer active non-expired subscription if present
  select s.plan_name
  into v_sub_plan
  from public.user_subscriptions s
  where s.user_id = p_user_id
    and s.status = 'active'
    and (s.expires_at is null or s.expires_at > now())
  order by s.created_at desc
  limit 1;

  if v_sub_plan is not null then
    v_plan := v_sub_plan;
  end if;

  select pl.daily_limit, pl.monthly_limit, pl.enabled
  into v_daily_limit, v_monthly_limit, v_enabled
  from public.plan_limits pl
  where pl.plan_name = v_plan
    and pl.feature = p_feature;

  if not found or not v_enabled then
    return jsonb_build_object(
      'allowed', false,
      'code', 'FEATURE_DISABLED',
      'plan', v_plan,
      'message', 'This feature is not enabled on your current plan.'
    );
  end if;

  -- Ensure day and month counter rows exist before locking
  insert into public.usage_counters (user_id, feature, period_type, period_start, used, reserved)
  values
    (p_user_id, p_feature, 'day', v_day_start, 0, 0),
    (p_user_id, p_feature, 'month', v_month_start, 0, 0)
  on conflict (user_id, feature, period_type, period_start) do nothing;

  -- Lock in deterministic order ('day' then 'month') to prevent deadlocks
  perform 1
  from public.usage_counters uc
  where uc.user_id = p_user_id
    and uc.feature = p_feature
    and (
      (uc.period_type = 'day' and uc.period_start = v_day_start)
      or (uc.period_type = 'month' and uc.period_start = v_month_start)
    )
  order by uc.period_type asc
  for update;

  select uc.used, uc.reserved
  into v_day_used, v_day_reserved
  from public.usage_counters uc
  where uc.user_id = p_user_id
    and uc.feature = p_feature
    and uc.period_type = 'day'
    and uc.period_start = v_day_start;

  select uc.used, uc.reserved
  into v_month_used, v_month_reserved
  from public.usage_counters uc
  where uc.user_id = p_user_id
    and uc.feature = p_feature
    and uc.period_type = 'month'
    and uc.period_start = v_month_start;

  if (v_day_used + v_day_reserved + p_units) > v_daily_limit then
    return jsonb_build_object(
      'allowed', false,
      'code', 'DAILY_LIMIT_EXCEEDED',
      'plan', v_plan,
      'daily_limit', v_daily_limit,
      'daily_used', v_day_used,
      'daily_reserved', v_day_reserved,
      'monthly_limit', v_monthly_limit,
      'monthly_used', v_month_used,
      'monthly_reserved', v_month_reserved,
      'message', format('Daily %s quota reached (%s/%s). Try again tomorrow UTC or upgrade your plan.', p_feature, v_day_used + v_day_reserved, v_daily_limit)
    );
  end if;

  if (v_month_used + v_month_reserved + p_units) > v_monthly_limit then
    return jsonb_build_object(
      'allowed', false,
      'code', 'MONTHLY_LIMIT_EXCEEDED',
      'plan', v_plan,
      'daily_limit', v_daily_limit,
      'daily_used', v_day_used,
      'daily_reserved', v_day_reserved,
      'monthly_limit', v_monthly_limit,
      'monthly_used', v_month_used,
      'monthly_reserved', v_month_reserved,
      'message', format('Monthly %s quota reached (%s/%s). Upgrade your plan for higher monthly capacity.', p_feature, v_month_used + v_month_reserved, v_monthly_limit)
    );
  end if;

  update public.usage_counters
  set reserved = reserved + p_units
  where user_id = p_user_id
    and feature = p_feature
    and (
      (period_type = 'day' and period_start = v_day_start)
      or (period_type = 'month' and period_start = v_month_start)
    );

  insert into public.usage_reservations (user_id, feature, units, day_start, month_start, status)
  values (p_user_id, p_feature, p_units, v_day_start, v_month_start, 'reserved')
  returning id into v_reservation_id;

  return jsonb_build_object(
    'allowed', true,
    'reservation_id', v_reservation_id,
    'plan', v_plan,
    'daily_limit', v_daily_limit,
    'daily_used', v_day_used,
    'daily_reserved', v_day_reserved + p_units,
    'monthly_limit', v_monthly_limit,
    'monthly_used', v_month_used,
    'monthly_reserved', v_month_reserved + p_units
  );
end;
$$;

revoke execute on function public.reserve_usage(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.reserve_usage(uuid, text, integer) to service_role;

-- 4. Atomic commit_usage(...)
create or replace function public.commit_usage(
  p_reservation_id uuid,
  p_provider text default 'nvidia',
  p_model text default null,
  p_input_tokens integer default 0,
  p_output_tokens integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res public.usage_reservations%rowtype;
  v_in_tokens integer := greatest(0, coalesce(p_input_tokens, 0));
  v_out_tokens integer := greatest(0, coalesce(p_output_tokens, 0));
begin
  select *
  into v_res
  from public.usage_reservations
  where id = p_reservation_id
    and status = 'reserved'
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'RESERVATION_NOT_ACTIVE');
  end if;

  perform 1
  from public.usage_counters uc
  where uc.user_id = v_res.user_id
    and uc.feature = v_res.feature
    and (
      (uc.period_type = 'day' and uc.period_start = v_res.day_start)
      or (uc.period_type = 'month' and uc.period_start = v_res.month_start)
    )
  order by uc.period_type asc
  for update;

  update public.usage_counters
  set
    reserved = greatest(0, reserved - v_res.units),
    used = used + v_res.units
  where user_id = v_res.user_id
    and feature = v_res.feature
    and (
      (period_type = 'day' and period_start = v_res.day_start)
      or (period_type = 'month' and period_start = v_res.month_start)
    );

  update public.usage_reservations
  set status = 'committed', finalized_at = now()
  where id = p_reservation_id;

  insert into public.usage_events (
    user_id, feature, provider, model, input_tokens, output_tokens, units, status
  )
  values (
    v_res.user_id, v_res.feature, coalesce(p_provider, 'nvidia'), p_model, v_in_tokens, v_out_tokens, v_res.units, 'success'
  );

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.commit_usage(uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.commit_usage(uuid, text, text, integer, integer) to service_role;

-- 5. Atomic release_usage(...)
create or replace function public.release_usage(
  p_reservation_id uuid,
  p_provider text default 'nvidia',
  p_model text default null,
  p_error_code text default 'REQUEST_FAILED',
  p_status text default 'refunded'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res public.usage_reservations%rowtype;
  v_event_status text := case when p_status in ('failed', 'refunded') then p_status else 'refunded' end;
begin
  select *
  into v_res
  from public.usage_reservations
  where id = p_reservation_id
    and status = 'reserved'
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'RESERVATION_NOT_ACTIVE');
  end if;

  perform 1
  from public.usage_counters uc
  where uc.user_id = v_res.user_id
    and uc.feature = v_res.feature
    and (
      (uc.period_type = 'day' and uc.period_start = v_res.day_start)
      or (uc.period_type = 'month' and uc.period_start = v_res.month_start)
    )
  order by uc.period_type asc
  for update;

  update public.usage_counters
  set reserved = greatest(0, reserved - v_res.units)
  where user_id = v_res.user_id
    and feature = v_res.feature
    and (
      (period_type = 'day' and period_start = v_res.day_start)
      or (period_type = 'month' and period_start = v_res.month_start)
    );

  update public.usage_reservations
  set status = 'released', finalized_at = now()
  where id = p_reservation_id;

  insert into public.usage_events (
    user_id, feature, provider, model, input_tokens, output_tokens, units, status, error_code
  )
  values (
    v_res.user_id, v_res.feature, coalesce(p_provider, 'nvidia'), p_model, 0, 0, v_res.units, v_event_status, p_error_code
  );

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.release_usage(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.release_usage(uuid, text, text, text, text) to service_role;

-- 6. Durable Burst Rate Limit RPC
create or replace function public.check_burst_rate_limit(
  p_bucket_key text,
  p_max_requests integer default 30,
  p_window_ms integer default 60000
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_reset_at timestamptz;
  v_window interval := make_interval(secs => greatest(1.0, p_window_ms / 1000.0));
  v_retry_secs integer;
begin
  insert into public.rate_limit_buckets (bucket_key, count, reset_at)
  values (p_bucket_key, 1, now() + v_window)
  on conflict (bucket_key) do update set
    count = case
      when public.rate_limit_buckets.reset_at <= now() then 1
      else public.rate_limit_buckets.count + 1
    end,
    reset_at = case
      when public.rate_limit_buckets.reset_at <= now() then now() + v_window
      else public.rate_limit_buckets.reset_at
    end
  returning count, reset_at into v_count, v_reset_at;

  if v_count > p_max_requests then
    v_retry_secs := greatest(1, ceil(extract(epoch from (v_reset_at - now())))::integer);
    return jsonb_build_object(
      'allowed', false,
      'remaining', 0,
      'retry_after_seconds', v_retry_secs
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'remaining', greatest(0, p_max_requests - v_count),
    'retry_after_seconds', 0
  );
end;
$$;

revoke execute on function public.check_burst_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_burst_rate_limit(text, integer, integer) to service_role;
