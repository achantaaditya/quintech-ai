-- ============================================================================
-- QUINTECH AI — Seed Plans & Default Quotas (Idempotent)
-- ============================================================================

insert into public.plans (name, display_name, description, is_active)
values
  ('free', 'Free Explorer', 'Starter cosmic workspace with daily and monthly quotas', true),
  ('pro', 'Quintech Pro', 'High-capacity workspace across Nemotron chat and Studios', true)
on conflict (name) do update set
  display_name = excluded.display_name,
  description = excluded.description,
  is_active = excluded.is_active;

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
on conflict (plan_name, feature) do update set
  daily_limit = excluded.daily_limit,
  monthly_limit = excluded.monthly_limit,
  enabled = excluded.enabled;

-- First admin must be promoted manually by an operator (never automatically):
-- insert into public.admin_users (user_id, role)
-- select id, 'super_admin' from auth.users where email = 'owner@example.com'
-- on conflict (user_id) do nothing;
