# QUINTECH AI — Production Deployment & Operations Runbook

> **Security Rule:** Never store or paste real API keys, database passwords, client secrets, or `service_role` keys into this repository, pull requests, or chat logs. Maintain all secrets strictly in your password manager and platform secret stores (Vercel Environment Variables / Supabase Dashboard).

---

## 1. Environment Separation Policy

| Environment | Git Branch | Supabase Project | Purpose |
| --- | --- | --- | --- |
| **Local Development** | Feature branches | Local CLI or separate Dev Supabase project | Coding, schema iteration, testing (`NVIDIA_API_KEY` optional via demo fallback) |
| **Vercel Preview** | Pull Requests | Separate Dev/Staging Supabase project (never production) | PR visual & API verification with Deployment Protection ON |
| **Vercel Production** | `main` | Dedicated Production Supabase project (`ap-south-1` Mumbai) | Live customer traffic; all secrets isolated to Production scope |

---

## 2. Production Environment Variables Checklist (Names Only)

Configure these in **Vercel → Project Settings → Environment Variables** under **Production** scope only (unless separate Dev values are assigned to Preview):

| Variable Name | Vercel Scope | Mark Sensitive? | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Production | No (public URL) | `https://<prod-project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production | No (public key) | Supabase Publishable / `anon` key |
| `SUPABASE_SERVICE_ROLE_KEY` | Production | **Yes (Server-only)** | Supabase Secret / `service_role` key; never `NEXT_PUBLIC_` |
| `NVIDIA_API_KEY` | Production | **Yes (Server-only)** | NVIDIA NIM inference key; missing key returns `503` in production |
| `NVIDIA_BASE_URL` | Production | No | `https://integrate.api.nvidia.com/v1` |
| `NVIDIA_MODEL_PRO` | Production | No | e.g. `nvidia/nemotron-3-ultra-550b-a55b` |
| `NVIDIA_MODEL_FAST` | Production | No | Verify active fast Nemotron ID on `build.nvidia.com` |
| `NVIDIA_MAX_TOKENS` | Production | No | `8192` |
| `NVIDIA_TIMEOUT_MS` | Production | No | `90000` (see Vercel `maxDuration` section below) |
| `IMAGE_PROVIDER` | Production | No | `none` (default disabled), `nvidia`, or `stability` |
| `IMAGE_API_KEY` | Production | **Yes (Server-only)** | Required only if `IMAGE_PROVIDER` is enabled (`nvidia` or `stability`) |
| `IMAGE_BASE_URL` | Production | No | `https://ai.api.nvidia.com/v1/genai` |
| `IMAGE_MODEL` | Production | No | `black-forest-labs/flux.1-dev` |
| `NEXT_PUBLIC_APP_URL` | Production | No | Canonical HTTPS domain (e.g. `https://quintech-ai.vercel.app`) |
| `RATE_LIMIT_MAX_REQUESTS` | Production | No | `30` |
| `RATE_LIMIT_WINDOW_MS` | Production | No | `60000` |

*(Optional for Vercel Pro/Enterprise large upload workaround — see Section 4.3: `VERCEL_SUPPORT_LARGE_REQUEST_BODY=1`.)*

---

## 3. Supabase Production Setup (`ap-south-1` Mumbai)

### 3.1 Dashboard Configuration
1. **Create Project:** Region `Asia South (Mumbai)` (`ap-south-1`). Save Project Ref, URL, `anon`/publishable key, `service_role`/secret key, and DB password in your password manager.
2. **Authentication → Sign In / Providers:**
   - **Email:** Enabled, **Confirm email** ON.
   - **Google:** Enabled using Client ID & Client Secret from Section 3.2.
3. **Authentication → URL Configuration:**
   - **Site URL:** `https://<your-production-domain>`
   - **Redirect URLs:**
     - `https://<your-production-domain>/auth/callback`
     - `https://<your-production-domain>/auth/confirm`
4. **Authentication → Emails (Custom SMTP):**
   - Toggle **Enable Custom SMTP** **On** (Resend, Brevo, or Amazon SES) with a verified domain sender so transactional confirmation and password reset emails are not blocked by Supabase's built-in 2 emails/hour test limit.

### 3.2 Google Cloud Console (OAuth 2.0)
1. **Google Auth platform / OAuth consent screen:** App name `QUINTECH AI`, support email, basic scopes (`openid`, `email`, `profile`). Switch **Publishing status** from **Testing** to **In Production** when opening sign-in to public users.
2. **Credentials → OAuth 2.0 Client ID (Web application):**
   - **Authorized JavaScript origins:** `https://<your-production-domain>` and `https://<prod-project-ref>.supabase.co`
   - **Authorized redirect URIs:** `https://<prod-project-ref>.supabase.co/auth/v1/callback`

### 3.3 Apply Migrations & Production Seeds
1. Link CLI locally (prompts interactively for DB password):
   ```bash
   supabase link --project-ref <prod-project-ref>
   ```
2. Preview migration plan before writing:
   ```bash
   supabase db push --dry-run
   ```
3. Apply migrations `20261211000001` through `20261213000003`:
   ```bash
   supabase db push
   ```
4. Apply baseline `plans` & `plan_limits` only (`supabase/seed.sql` contains zero test users):
   - Paste and run [`supabase/seed.sql`](./supabase/seed.sql) in the Supabase Dashboard **SQL Editor** (or via Postgres connection).

### 3.4 Production DB & Storage Verification Queries
Run in **SQL Editor** and inspect results:
```sql
-- 1. Confirm RLS is enabled on every public table
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;

-- 2. Confirm 3 private storage buckets exist (public = false)
select id, public, file_size_limit
from storage.buckets
where id in ('generated-documents', 'generated-images', 'uploaded-documents');

-- 3. Confirm storage.objects policies exist
select policyname, cmd, roles
from pg_policies
where schemaname = 'storage' and tablename = 'objects';

-- 4. Confirm quota & rate-limit RPCs are NOT executable by anon or authenticated
select routine_name, grantee, privilege_type
from information_schema.routine_privileges
where routine_schema = 'public'
  and routine_name in ('reserve_usage', 'commit_usage', 'release_usage', 'check_burst_rate_limit');
```

### 3.5 First Admin Bootstrap (Post-Deployment Only)
Never auto-promote users. After you register your production account through `/register` or Google sign-in and deploy, either:
- Run locally with **production** credentials loaded temporarily into your local shell (never committed):
  ```bash
  node scripts/bootstrap-admin.mjs --email owner@example.com --role super_admin
  ```
- Or run in Supabase **SQL Editor**:
  ```sql
  insert into public.admin_users (user_id, role)
  select id, 'super_admin' from auth.users where email = 'owner@example.com'
  on conflict (user_id) do nothing;
  ```

---

## 4. Vercel Deployment & Technical Audit

### 4.1 Import & Region Settings
- **Repository:** `achantaaditya/quintech-ai`, **Framework Preset:** Next.js (`24.x`, Fluid Compute ON), **Production Branch:** `main`.
- **Functions Region:** [`vercel.json`](./vercel.json) pins `"regions": ["bom1"]` (Mumbai) to co-locate compute with Supabase `ap-south-1` (works as the 1 configured region on Vercel Hobby).
- **Preview Protection:** **Vercel SSO Protection** (`all_except_custom_domains`) and **Git Fork Protection** are enabled; keep Preview scope free of production Supabase keys.

### 4.2 Function `maxDuration` Configuration
Every heavy endpoint configures explicit `maxDuration` (well within Vercel Hobby's **300s** Fluid Compute cap):
- `app/api/chat/route.ts`: `export const maxDuration = 120;` (covers SSE streaming + `NVIDIA_TIMEOUT_MS=90000` + quota commit/release)
- `app/api/studios/{pdf,docx,xlsx,pptx,image}/route.ts`: `export const maxDuration = 120;` (covers multi-slide PPTX, Image NIM, and multi-sheet XLSX generation)
- `app/api/files/analyze/route.ts`: `export const maxDuration = 120;` (Storage download + extraction + Nemotron synthesis)
- `app/api/files/upload/route.ts` & `app/api/chat/guest/route.ts`: `export const maxDuration = 60;`

### 4.3 Request Body Size Limit & Direct-to-Storage Uploads (10 MB Support on Hobby)
- **Vercel constraint:** Standard Vercel Serverless Functions enforce a **4.5 MB** request body limit (`413 FUNCTION_PAYLOAD_TOO_LARGE`).
- **Implemented solution:** [`FileAnalysisClient`](./components/studios/FileAnalysisClient.tsx) + [`/api/files/upload`](./app/api/files/upload/route.ts) use direct-to-Supabase-Storage signed upload URLs (`action: "prepare"` -> `supabase.storage.from("uploaded-documents").uploadToSignedUrl(...)` -> `action: "complete"`, or `action: "abort"` on error). Only tiny JSON metadata payloads pass through Vercel functions while up to **10 MB** binaries transfer directly to private bucket `uploaded-documents`, where the server downloads, validates magic bytes/structure, records `generated_files`, and commits quota (or deletes corrupt objects & refunds quota on failure). Small-payload `multipart/form-data` uploads (`<= 4.5 MB`) remain supported as a fallback.

---

## 5. Post-Deployment Smoke Test Checklist

1. **HTTPS & Security Headers:** Load `https://<domain>/` and inspect response headers for `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
2. **Route Protection:** While logged out, open `/chat`, `/dashboard`, `/studios`, `/admin` → confirm `307` redirect to `/login`; confirm `/api/chat`, `/api/dashboard`, `/api/admin/users` return `401`.
3. **Email Sign-Up & Confirmation:** Register on `/register`, confirm email arrives via Custom SMTP, click link to `/auth/confirm`, and verify redirect into workspace.
4. **Google OAuth:** Click **Continue with Google** on `/login` and confirm redirect back through `/auth/callback` works cleanly.
5. **Nemotron Streaming & Quota Accounting:** Send a prompt in `/chat`, verify streamed SSE reply + check `/dashboard` shows `chat` usage incremented by `1`.
6. **PDF Studio & Private Isolation:** Generate a PDF on `/studios/pdf`, download via signed URL; test the same `fileId` from a second test user session (`GET /api/files/download?fileId=...`) and confirm `403`/`404` denial.
7. **Quota Exhaustion:** Reach a feature daily limit on a Free account and verify HTTP `429` clean UI error without leaking stack traces.
8. **Admin Authorization & Audit Log:** Before bootstrap confirm `/admin` and `/api/admin/users` return `403` for normal users; bootstrap your account (`scripts/bootstrap-admin.mjs`), perform a plan or limit update on `/admin`, and verify an entry appears in **Audit Log** (`admin_audit_log`).
9. **Secret Hygiene Audit:** View page source and browser network tab — confirm zero `NVIDIA_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or `IMAGE_API_KEY` values exist in client bundles or responses.
10. **Runtime Logs:** Inspect **Vercel → Logs** and **Supabase → Logs** for unhandled `500`s or RLS errors.

---

## 6. Operations, Alerts, Backups & Rollback Plan

### 6.1 Security, 2FA & Spend Guardrails
- **Account 2FA Everywhere:** Enforce hardware/TOTP 2FA on **GitHub**, **Vercel**, **Supabase**, and **Google Cloud Console** owner accounts.
- **Vercel Deployment Protection:** Enabled on Previews (`ssoProtection` + `gitForkProtection`); configure **Vercel Spend Management** budget alerts.
- **Supabase Backups & Spend Cap:** Upgrade/enable **Daily Backups / Point-in-Time Recovery (PITR)** on Pro/Enterprise plans before accepting production user data, and set **Billing Spend Cap / Usage Alerts**.
- **NVIDIA NIM Usage Alerts:** Monitor token consumption in `build.nvidia.com` and configure rate/usage alerts or key rotation schedules.

### 6.2 Application Rollback (Vercel)
Revert production traffic instantaneously without rebuilding:
```bash
vercel rollback [previous-deployment-url-or-id]
vercel rollback status
```
Or in **Vercel Dashboard → Deployments → (previous healthy Ready deployment) → `...` → Instant Rollback**.

### 6.3 Database Down-Migration Plan (Prepared Before Needed)
> Take a database backup / snapshot before running any destructive down-migration. Execute in reverse dependency order (`0004` → `0003` → `0002` → `0001`) only if rolling back migrations completely:

```sql
-- ============================================================================
-- DOWN-MIGRATION STEP 1: Revert 20261213000003_private_storage_buckets.sql
-- ============================================================================
drop policy if exists "Users can read their own quintech storage objects" on storage.objects;
drop policy if exists "Users can upload to their own quintech storage folder" on storage.objects;
drop policy if exists "Users can update their own quintech storage objects" on storage.objects;
drop policy if exists "Users can delete their own quintech storage objects" on storage.objects;
-- Only remove buckets if objects have already been emptied:
-- delete from storage.objects where bucket_id in ('generated-documents', 'generated-images', 'uploaded-documents');
-- delete from storage.buckets where id in ('generated-documents', 'generated-images', 'uploaded-documents');

-- ============================================================================
-- DOWN-MIGRATION STEP 2: Revert 20261213000002_atomic_quotas_and_rate_limit.sql
-- ============================================================================
drop function if exists public.check_burst_rate_limit(text, integer, integer);
drop function if exists public.release_usage(uuid, text, text, text, text);
drop function if exists public.commit_usage(uuid, text, text, integer, integer);
drop function if exists public.reserve_usage(uuid, text, integer);
drop table if exists public.rate_limit_buckets;
drop table if exists public.usage_reservations;

-- ============================================================================
-- DOWN-MIGRATION STEP 3: Revert 20261213000001_plans_quotas_files_admin.sql
-- ============================================================================
drop table if exists public.admin_audit_log;
drop table if exists public.admin_users;
drop table if exists public.generated_files;
drop table if exists public.usage_events;
drop table if exists public.usage_counters;
drop table if exists public.user_subscriptions;
drop trigger if exists trg_protect_profile_columns on public.profiles;
drop function if exists public.protect_profile_privileged_columns();
grant update on public.profiles to authenticated;
alter table public.messages
  drop column if exists output_tokens,
  drop column if exists input_tokens,
  drop column if exists model;
alter table public.profiles
  drop column if exists status,
  drop column if exists plan;
drop table if exists public.plan_limits;
drop table if exists public.plans;

-- ============================================================================
-- DOWN-MIGRATION STEP 4: Revert 20261211000001_initial_schema.sql (FULL WIPE)
-- ============================================================================
-- drop trigger if exists on_auth_user_created on auth.users;
-- drop function if exists public.handle_new_user();
-- drop trigger if exists trg_conversations_updated_at on public.conversations;
-- drop trigger if exists trg_profiles_updated_at on public.profiles;
-- drop function if exists public.handle_updated_at();
-- drop table if exists public.messages;
-- drop table if exists public.conversations;
-- drop table if exists public.profiles;
```
