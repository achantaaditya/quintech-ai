-- ============================================================================
-- Migration 0002: Plans, Limits, Subscriptions, Quotas, Files, Admin & RLS
-- Extends existing tables without recreating them.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Plans & Plan Limits
-- ----------------------------------------------------------------------------
create table if not exists public.plans (
  name text primary key check (name ~ '^[a-z][a-z0-9_-]{1,31}$'),
  display_name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.plans enable row level security;

create policy "Authenticated users can view active plans"
  on public.plans for select to authenticated
  using (is_active = true);

revoke insert, update, delete on public.plans from anon, authenticated;
grant select on public.plans to authenticated;

drop trigger if exists trg_plans_updated_at on public.plans;
create trigger trg_plans_updated_at
  before update on public.plans
  for each row execute function public.handle_updated_at();

create table if not exists public.plan_limits (
  id uuid primary key default gen_random_uuid(),
  plan_name text not null references public.plans(name) on delete cascade,
  feature text not null check (feature in ('chat', 'image', 'pdf', 'docx', 'xlsx', 'pptx', 'upload')),
  daily_limit integer not null check (daily_limit >= 0),
  monthly_limit integer not null check (monthly_limit >= 0),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_name, feature)
);

create index if not exists idx_plan_limits_plan_feature
  on public.plan_limits (plan_name, feature);

alter table public.plan_limits enable row level security;

create policy "Authenticated users can view plan limits"
  on public.plan_limits for select to authenticated
  using (true);

revoke insert, update, delete on public.plan_limits from anon, authenticated;
grant select on public.plan_limits to authenticated;

drop trigger if exists trg_plan_limits_updated_at on public.plan_limits;
create trigger trg_plan_limits_updated_at
  before update on public.plan_limits
  for each row execute function public.handle_updated_at();

-- Seed baseline plans immediately so profiles.plan FK is always valid
insert into public.plans (name, display_name, description)
values
  ('free', 'Free Explorer', 'Starter cosmic workspace with daily and monthly quotas'),
  ('pro', 'Quintech Pro', 'High-capacity workspace across Nemotron chat and Studios')
on conflict (name) do update set
  display_name = excluded.display_name,
  description = excluded.description;

insert into public.plan_limits (plan_name, feature, daily_limit, monthly_limit, enabled)
values
  ('free', 'chat',   20,  300, true),
  ('free', 'image',   3,   30, true),
  ('free', 'pdf',     5,   50, true),
  ('free', 'docx',    5,   50, true),
  ('free', 'xlsx',    3,   30, true),
  ('free', 'pptx',    1,   10, true),
  ('free', 'upload',  5,   50, true),
  ('pro',  'chat',  200, 4000, true),
  ('pro',  'image',  30,  400, true),
  ('pro',  'pdf',    50,  750, true),
  ('pro',  'docx',   50,  750, true),
  ('pro',  'xlsx',   30,  450, true),
  ('pro',  'pptx',   15,  200, true),
  ('pro',  'upload', 50,  750, true)
on conflict (plan_name, feature) do nothing;

-- ----------------------------------------------------------------------------
-- 2. Extend Profiles (plan, status, privilege-escalation lock)
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists plan text not null default 'free' references public.plans(name),
  add column if not exists status text not null default 'active' check (status in ('active', 'suspended'));

-- Restrict column-level UPDATE so authenticated users cannot alter plan or status
revoke update on public.profiles from anon, authenticated;
grant select, insert on public.profiles to authenticated;
grant update (full_name, avatar_url, preferred_model) on public.profiles to authenticated;

-- Enforce that INSERT by authenticated users always starts on free + active
drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert to authenticated
  with check (
    (select auth.uid()) = id
    and plan = 'free'
    and status = 'active'
  );

-- Defense-in-depth trigger preventing client roles from changing plan/status
create or replace function public.protect_profile_privileged_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.plan is distinct from old.plan then
      raise exception 'Insufficient privileges to modify plan';
    end if;
    if new.status is distinct from old.status then
      raise exception 'Insufficient privileges to modify status';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_columns on public.profiles;
create trigger trg_protect_profile_columns
  before update on public.profiles
  for each row execute function public.protect_profile_privileged_columns();

-- ----------------------------------------------------------------------------
-- 3. Extend Conversations & Messages (model + token counts + indexes)
-- ----------------------------------------------------------------------------
create index if not exists idx_conversations_user_created
  on public.conversations (user_id, created_at desc);

alter table public.messages
  add column if not exists model text,
  add column if not exists input_tokens integer not null default 0 check (input_tokens >= 0),
  add column if not exists output_tokens integer not null default 0 check (output_tokens >= 0);

create index if not exists idx_messages_user_created
  on public.messages (user_id, created_at desc);

grant select, insert, update, delete on public.conversations to authenticated;
grant select, insert, update, delete on public.messages to authenticated;
grant all on all tables in schema public to service_role;

-- ----------------------------------------------------------------------------
-- 4. User Subscriptions
-- ----------------------------------------------------------------------------
create table if not exists public.user_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_name text not null references public.plans(name),
  status text not null check (status in ('active', 'canceled', 'expired', 'past_due')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_subscriptions_user_created
  on public.user_subscriptions (user_id, created_at desc);

alter table public.user_subscriptions enable row level security;

create policy "Users can view their own subscriptions"
  on public.user_subscriptions for select to authenticated
  using ( (select auth.uid()) = user_id );

revoke insert, update, delete on public.user_subscriptions from anon, authenticated;
grant select on public.user_subscriptions to authenticated;

drop trigger if exists trg_user_subscriptions_updated_at on public.user_subscriptions;
create trigger trg_user_subscriptions_updated_at
  before update on public.user_subscriptions
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Usage Counters & Usage Events
-- ----------------------------------------------------------------------------
create table if not exists public.usage_counters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  feature text not null check (feature in ('chat', 'image', 'pdf', 'docx', 'xlsx', 'pptx', 'upload')),
  period_type text not null check (period_type in ('day', 'month')),
  period_start date not null,
  used integer not null default 0 check (used >= 0),
  reserved integer not null default 0 check (reserved >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, feature, period_type, period_start)
);

create index if not exists idx_usage_counters_user_period
  on public.usage_counters (user_id, period_start desc);

alter table public.usage_counters enable row level security;

create policy "Users can view their own usage counters"
  on public.usage_counters for select to authenticated
  using ( (select auth.uid()) = user_id );

revoke insert, update, delete on public.usage_counters from anon, authenticated;
grant select on public.usage_counters to authenticated;

drop trigger if exists trg_usage_counters_updated_at on public.usage_counters;
create trigger trg_usage_counters_updated_at
  before update on public.usage_counters
  for each row execute function public.handle_updated_at();

create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  feature text not null check (feature in ('chat', 'image', 'pdf', 'docx', 'xlsx', 'pptx', 'upload')),
  provider text not null,
  model text,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  units integer not null default 1 check (units >= 0),
  status text not null check (status in ('success', 'failed', 'refunded')),
  error_code text,
  created_at timestamptz not null default now()
);

create index if not exists idx_usage_events_user_created
  on public.usage_events (user_id, created_at desc);

alter table public.usage_events enable row level security;

create policy "Users can view their own usage events"
  on public.usage_events for select to authenticated
  using ( (select auth.uid()) = user_id );

revoke insert, update, delete on public.usage_events from anon, authenticated;
grant select on public.usage_events to authenticated;

-- ----------------------------------------------------------------------------
-- 6. Generated Files
-- ----------------------------------------------------------------------------
create table if not exists public.generated_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  file_name text not null,
  file_type text not null check (file_type in ('pdf', 'docx', 'xlsx', 'pptx', 'png', 'jpg', 'webp', 'txt', 'csv', 'md')),
  storage_bucket text not null check (storage_bucket in ('generated-documents', 'generated-images', 'uploaded-documents')),
  storage_path text not null unique,
  generation_type text not null,
  file_size bigint not null check (file_size >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_generated_files_user_created
  on public.generated_files (user_id, created_at desc);

alter table public.generated_files enable row level security;

create policy "Users can view their own generated files"
  on public.generated_files for select to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can insert their own generated files"
  on public.generated_files for insert to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "Users can delete their own generated files"
  on public.generated_files for delete to authenticated
  using ( (select auth.uid()) = user_id );

grant select, insert, delete on public.generated_files to authenticated;
revoke update on public.generated_files from anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. Server-Only Admin Registry & Admin Audit Log
-- Roles NEVER come from user_metadata and first user is NEVER auto-promoted.
-- ----------------------------------------------------------------------------
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'admin' check (role in ('admin', 'super_admin')),
  granted_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
revoke all on public.admin_users from public, anon, authenticated;

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references auth.users(id),
  action text not null,
  target_user_id uuid references auth.users(id),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_log_admin_created
  on public.admin_audit_log (admin_id, created_at desc);

create index if not exists idx_admin_audit_log_target_created
  on public.admin_audit_log (target_user_id, created_at desc);

alter table public.admin_audit_log enable row level security;
revoke all on public.admin_audit_log from public, anon, authenticated;
