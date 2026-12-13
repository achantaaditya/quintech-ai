-- ============================================================================
-- QUINTECH AI — M3 RLS Isolation & Privilege Escalation Test Suite
-- Designed to execute inside an ephemeral Postgres instance against the exact
-- migrations in supabase/migrations/ and supabase/seed.sql.
-- ============================================================================

-- Seed two test users in auth.users
insert into auth.users (id, email, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', 'usera@quintech.test', '{"full_name":"User A"}'),
  ('22222222-2222-2222-2222-222222222222', 'userb@quintech.test', '{"full_name":"User B"}');

-- Verify handle_new_user populated profiles as free/active and NEVER auto-promoted to admin_users
do $$
declare
  v_admin_count int;
  v_plan text;
  v_status text;
begin
  select count(*) into v_admin_count from public.admin_users;
  if v_admin_count <> 0 then
    raise exception 'FAIL: First user was auto-promoted into admin_users (% rows)', v_admin_count;
  end if;

  select plan, status into v_plan, v_status
  from public.profiles where id = '11111111-1111-1111-1111-111111111111';
  if v_plan <> 'free' or v_status <> 'active' then
    raise exception 'FAIL: Unexpected default profile state plan=%, status=%', v_plan, v_status;
  end if;
end $$;

-- Seed owned records for User A and User B as superuser/service_role
insert into public.conversations (id, user_id, title, model_id)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'A Secret Chat', 'quintech-pro'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'B Secret Chat', 'quintech-pro');

insert into public.messages (id, conversation_id, user_id, role, content, model, input_tokens, output_tokens)
values
  ('aaaa1111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'user', 'Hello from A', 'nvidia/nemotron-3-ultra-550b-a55b', 10, 0),
  ('bbbb2222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'user', 'Hello from B', 'nvidia/nemotron-3-ultra-550b-a55b', 12, 0);

insert into public.user_subscriptions (user_id, plan_name, status)
values
  ('11111111-1111-1111-1111-111111111111', 'free', 'active'),
  ('22222222-2222-2222-2222-222222222222', 'pro', 'active');

insert into public.usage_counters (user_id, feature, period_type, period_start, used, reserved)
values
  ('11111111-1111-1111-1111-111111111111', 'chat', 'day', current_date, 2, 0),
  ('22222222-2222-2222-2222-222222222222', 'chat', 'day', current_date, 9, 0);

insert into public.usage_events (user_id, feature, provider, model, input_tokens, output_tokens, units, status)
values
  ('11111111-1111-1111-1111-111111111111', 'chat', 'nvidia', 'nvidia/nemotron-3-ultra-550b-a55b', 10, 20, 1, 'success'),
  ('22222222-2222-2222-2222-222222222222', 'chat', 'nvidia', 'nvidia/nemotron-3-ultra-550b-a55b', 12, 30, 1, 'success');

insert into public.generated_files (user_id, file_name, file_type, storage_bucket, storage_path, generation_type, file_size)
values
  ('11111111-1111-1111-1111-111111111111', 'a.pdf', 'pdf', 'generated-documents', '11111111-1111-1111-1111-111111111111/a.pdf', 'report', 1024),
  ('22222222-2222-2222-2222-222222222222', 'b.pdf', 'pdf', 'generated-documents', '22222222-2222-2222-2222-222222222222/b.pdf', 'report', 2048);

-- Switch execution context to authenticated User A
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

-- 1. User A reads own rows ONLY (never sees User B)
do $$
declare
  c_profiles int;
  c_convs int;
  c_msgs int;
  c_subs int;
  c_counters int;
  c_events int;
  c_files int;
  c_plans int;
  c_limits int;
begin
  select count(*) into c_profiles from public.profiles;
  select count(*) into c_convs from public.conversations;
  select count(*) into c_msgs from public.messages;
  select count(*) into c_subs from public.user_subscriptions;
  select count(*) into c_counters from public.usage_counters;
  select count(*) into c_events from public.usage_events;
  select count(*) into c_files from public.generated_files;
  select count(*) into c_plans from public.plans;
  select count(*) into c_limits from public.plan_limits;

  if c_profiles <> 1 or c_convs <> 1 or c_msgs <> 1 or c_subs <> 1 or c_counters <> 1 or c_events <> 1 or c_files <> 1 then
    raise exception 'FAIL: Cross-user read leak detected (profiles=%, convs=%, msgs=%, subs=%, counters=%, events=%, files=%)',
      c_profiles, c_convs, c_msgs, c_subs, c_counters, c_events, c_files;
  end if;

  if c_plans <> 2 or c_limits <> 14 then
    raise exception 'FAIL: Expected 2 seeded plans and 14 plan_limits, got plans=%, limits=%', c_plans, c_limits;
  end if;
end $$;

-- 2. User A cannot update User B's rows
do $$
declare
  v_rows int;
begin
  update public.conversations set title = 'Hacked' where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'FAIL: User A updated User B conversation';
  end if;

  delete from public.generated_files where user_id = '22222222-2222-2222-2222-222222222222';
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'FAIL: User A deleted User B file';
  end if;
end $$;

-- 3. User A CAN update own full_name, CANNOT update own plan or status
do $$
begin
  update public.profiles set full_name = 'User A Updated' where id = '11111111-1111-1111-1111-111111111111';

  begin
    update public.profiles set plan = 'pro' where id = '11111111-1111-1111-1111-111111111111';
    raise exception 'FAIL: User A was allowed to escalate profiles.plan';
  exception when insufficient_privilege or others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  begin
    update public.profiles set status = 'suspended' where id = '11111111-1111-1111-1111-111111111111';
    raise exception 'FAIL: User A was allowed to mutate profiles.status';
  exception when insufficient_privilege or others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

-- 4. User A cannot insert/mutate usage_counters, usage_events, plans, plan_limits, admin_users, or admin_audit_log
do $$
begin
  begin
    insert into public.usage_counters (user_id, feature, period_type, period_start, used, reserved)
    values ('11111111-1111-1111-1111-111111111111', 'chat', 'month', current_date, 0, 0);
    raise exception 'FAIL: User A inserted into usage_counters';
  exception when insufficient_privilege then null;
  end;

  begin
    perform * from public.admin_users;
    raise exception 'FAIL: User A read admin_users';
  exception when insufficient_privilege then null;
  end;

  begin
    perform * from public.admin_audit_log;
    raise exception 'FAIL: User A read admin_audit_log';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.messages (conversation_id, user_id, role, content)
    values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '11111111-1111-1111-1111-111111111111', 'user', 'Injected into B');
    raise exception 'FAIL: User A injected message into User B conversation';
  exception when insufficient_privilege or others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

commit;

\echo 'ALL M3 RLS & PRIVILEGE ISOLATION TESTS PASSED'
