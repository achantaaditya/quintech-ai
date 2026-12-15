# QUINTECH AI

**QUINTECH AI** is an immersive 3D cosmic AI workspace built by **Quintech Technologies**, powered by **NVIDIA Nemotron**. It combines a reactive Three.js / React Three Fiber universe and custom GLSL plasma shaders with Supabase authentication, atomic quota enforcement, cloud chat persistence, private Supabase Storage, Document Studios (PDF, DOCX, XLSX, PPTX), optional Image Studio, secure File Upload & Analysis, a User Dashboard, and an Admin Control Panel.

---

## Key Capabilities

- **3D Cosmic Environment & Reactive AI Core**
  - Custom GLSL vertex & fragment shaders for the **Quintech AI Core** (`3d/`) with geodesic wireframe, orbital rings, parallax Hero showcase (`QUINTECH AI` 3D typography), and real-time thinking/streaming reactivity.
  - Performance safeguards: dynamic client WebGL loading (`ssr: false`), pixel-ratio capping, Low/Medium/High quality tiers, and automatic 2D cosmic fallback for reduced motion or non-WebGL browsers.

- **Authenticated AI Chat Workspace (`/chat`)**
  - Powered exclusively by **NVIDIA Nemotron** (`/api/chat`) over SSE with abort support, live token usage accounting, full GFM Markdown, syntax highlighting, XSS sanitization (`rehype-sanitize`), voice input (Web Speech API), text-to-speech playback, and text/code attachments.
  - Persistent cloud conversations & messages in Supabase Postgres (with server-side ownership checks).

- **Document Studios (`/studios`)**
  - **PDF Studio** (`/studios/pdf`): reports, resumes, proposals, invoices, documentation (`pdf-lib`).
  - **DOCX Studio** (`/studios/docx`): structured sections, tables, headers/footers, page numbers (`docx`).
  - **XLSX Studio** (`/studios/xlsx`): multi-sheet workbooks, allowlisted Excel formulas (`SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `ROUND`, `IF`), automatic summary sheets (`exceljs`).
  - **PPTX Studio** (`/studios/pptx`): pitch, business, and education decks (`pptxgenjs`).
  - Every Studio validates Nemotron JSON output with Zod before in-memory rendering, stores files in private Supabase Storage, records metadata in `generated_files`, and serves short-lived signed download URLs.

- **Optional Image Studio (`/studios/image`)**
  - Disabled safely by default (`IMAGE_PROVIDER=none`). Supports **NVIDIA GenAI NIM** (`https://ai.api.nvidia.com/v1/genai`) or **Stability AI** via server-only `IMAGE_API_KEY`, optional Nemotron prompt refinement, quota tracking, preview, and private storage history.

- **File Upload & Analysis (`/studios/analyze`)**
  - Accepts PDF, DOCX, TXT, CSV, XLSX, and PPTX (up to 10 MB) with magic-byte/archive content validation (`unpdf`, `jszip`, `exceljs`), private storage upload, ownership checks, explicit API transfer consent notice, and NVIDIA Nemotron summarization, Q&A, table extraction, and executive reports.

- **Dashboard, Quotas & Admin Area (`/dashboard`, `/account`, `/admin`)**
  - Atomic Postgres UTC daily & monthly quota engine (`reserve_usage`, `commit_usage`, `release_usage`) with automatic refunds on failures/aborts and durable Postgres burst rate limiting.
  - Admin console (`/admin`) protected via `Proxy` middleware and server-side `public.admin_users` verification: user search, plan changes (`free`/`pro`), suspension/reactivation, live plan limit overrides, NVIDIA/Supabase/Storage health checks, and immutable `admin_audit_log` tracking.

---

## Prerequisites & Local Development

1. Install dependencies using the pinned lockfile:
   ```bash
   npm ci
   cp .env.example .env.local
   ```
2. Configure `.env.local` (never commit `.env` or `.env.local`).
3. Start the development server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

> **Development vs. Production Fallback:** When `NVIDIA_API_KEY` is unset in `development`, chat and document studios run with **Quintech Demo Core** so UI flows can be exercised locally. In `production`, missing `NVIDIA_API_KEY` returns a strict `503 Service not configured` response.

### Optional Guest Chat Test Mode (Localhost)

Set `ENABLE_GUEST_CHAT=true` in `.env.local` to let anyone open `/` and `/chat` locally and stream Nemotron replies without logging in or running Supabase:
- **Strict Scope:** Guests can only access `/` and text chat (`/chat` via `/api/chat/guest`) with browser-only `localStorage` state and zero database writes. `/dashboard`, `/account`, `/admin`, `/studios/*`, file uploads, downloads, and `/api/chat` remain strictly protected (`307`/`401`).
- **Production Safety Default:** When `NODE_ENV=production` or `VERCEL_ENV=production`, guest mode stays **disabled** even if `ENABLE_GUEST_CHAT=true`, unless `ALLOW_GUEST_CHAT_IN_PRODUCTION=true` is explicitly set too.
- **Cost, Abuse & Limiter Notice:** Guest mode relies on an in-memory per-cookie (`quintech_guest_id`, `httpOnly`, `SameSite=Lax`) and per-IP burst (5 req/min) + daily cap limiter meant for single-instance localhost testing. Never enable guest chat in a multi-instance or public deployment without a durable external store (Redis/Postgres) and strict spend alerts, because unauthenticated visitors consume your `NVIDIA_API_KEY` inference credits.
- **Optional LAN Sharing (Off by Default):** To test on other devices over your local Wi-Fi:
  ```bash
  npm run dev -- -H 0.0.0.0
  ```
  Then open `http://<your-mac-lan-ip>:3000` (also add your LAN IP to `allowedDevOrigins` in [`next.config.ts`](./next.config.ts) if HMR warns). **Warning:** any device on that Wi-Fi network can send guest requests against your `NVIDIA_API_KEY` credits up to the daily/burst limits.

---

## Environment Variables

| Variable | Scope | Required | Description |
| --- | --- | --- | --- |
| `NVIDIA_API_KEY` | Server only | Yes (Prod) | NVIDIA NIM inference API key (`nvapi-...`) |
| `NVIDIA_BASE_URL` | Server only | No | OpenAI-compatible NVIDIA base URL (default: `https://integrate.api.nvidia.com/v1`) |
| `NVIDIA_MODEL_FAST` | Server only | No | Model for Quintech Fast (verify active IDs at `build.nvidia.com`) |
| `NVIDIA_MODEL_PRO` | Server only | No | Model for Quintech Pro / Architect / Oracle (default: `nvidia/nemotron-3-ultra-550b-a55b`) |
| `NVIDIA_MAX_TOKENS` | Server only | No | Max completion tokens (default: `8192`) |
| `NVIDIA_TIMEOUT_MS` | Server only | No | Request timeout in ms (default: `90000`) |
| `IMAGE_PROVIDER` | Server only | No | `none` (default), `nvidia`, or `stability` |
| `IMAGE_API_KEY` | Server only | Optional | Image provider API key (required when `IMAGE_PROVIDER` != `none`) |
| `IMAGE_BASE_URL` | Server only | No | Default: `https://ai.api.nvidia.com/v1/genai` |
| `IMAGE_MODEL` | Server only | No | Default: `black-forest-labs/flux.1-dev` |
| `NEXT_PUBLIC_SUPABASE_URL` | Public + Server | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public + Server | Yes | Supabase anon / publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server only** | Yes | Supabase service role key (used strictly on the server for quota RPCs, storage admin, and admin APIs) |
| `NEXT_PUBLIC_APP_URL` | Public + Server | Recommended | Canonical deployment URL (e.g. `https://your-app.vercel.app`) |
| `RATE_LIMIT_MAX_REQUESTS` | Server only | No | Max burst requests per window per IP/user (default: `30`) |
| `RATE_LIMIT_WINDOW_MS` | Server only | No | Burst rate limit window in ms (default: `60000`) |
| `ENABLE_GUEST_CHAT` | Server only | No | Optional Guest Chat Test Mode (`false` by default; `true` enables `/chat` + `/api/chat/guest` locally without Supabase auth) |
| `ALLOW_GUEST_CHAT_IN_PRODUCTION` | Server only | No | Safety override (`false` by default). Must be `true` in addition to `ENABLE_GUEST_CHAT=true` to allow guest mode when `NODE_ENV=production` or `VERCEL_ENV=production` |
| `GUEST_CHAT_MAX_MESSAGES_PER_DAY` | Server only | No | Daily guest chat cap per `quintech_guest_id` cookie & client IP (default: `10`) |
| `GUEST_CHAT_MAX_MESSAGE_CHARS` | Server only | No | Max prompt length in characters per guest chat message (default: `2000`) |
| `GUEST_CHAT_MAX_TOKENS` | Server only | No | Max Nemotron output tokens for guest replies (default: `1024`) |

---

## Supabase Setup (Database, RLS, Auth & Storage)

1. Create a new Supabase project (use a dedicated dev project first; never run unreviewed migrations on production).
2. Apply all versioned SQL migrations in order (via Supabase CLI `supabase db push` or Supabase Dashboard **SQL Editor**):
   - [`supabase/migrations/20261211000001_initial_schema.sql`](./supabase/migrations/20261211000001_initial_schema.sql) — `profiles`, `conversations`, `messages`, ownership RLS, signup trigger
   - [`supabase/migrations/20261213000001_plans_quotas_files_admin.sql`](./supabase/migrations/20261213000001_plans_quotas_files_admin.sql) — `plans`, `plan_limits`, `user_subscriptions`, `usage_counters`, `usage_events`, `generated_files`, `admin_users`, `admin_audit_log`, column protection trigger
   - [`supabase/migrations/20261213000002_atomic_quotas_and_rate_limit.sql`](./supabase/migrations/20261213000002_atomic_quotas_and_rate_limit.sql) — `rate_limits`, `reserve_usage`, `commit_usage`, `release_usage`, `check_rate_limit`
   - [`supabase/migrations/20261213000003_private_storage_buckets.sql`](./supabase/migrations/20261213000003_private_storage_buckets.sql) — private buckets (`generated-documents`, `generated-images`, `uploaded-documents`) + `storage.objects` owner RLS
3. Run [`supabase/seed.sql`](./supabase/seed.sql) to populate default `free` and `pro` plan quotas.
4. **Authentication & Email Settings:**
   - Enable **Email** provider (enable email confirmation for production).
   - Set **Site URL** to your `NEXT_PUBLIC_APP_URL`.
   - Add Redirect URLs:
     - `http://localhost:3000/auth/callback`
     - `http://localhost:3000/auth/confirm`
     - `https://your-domain.com/auth/callback`
     - `https://your-domain.com/auth/confirm`

### Google OAuth Setup
1. Create an OAuth 2.0 Client ID (Web Application) in Google Cloud Console.
2. Set its Authorized Redirect URI to `https://<your-project-ref>.supabase.co/auth/v1/callback`.
3. In Supabase Dashboard → **Authentication → Providers → Google**, enable Google and paste your Client ID and Client Secret.

---

## NVIDIA API & Image Studio Setup

1. Create an API key on [build.nvidia.com](https://build.nvidia.com) (`nvapi-...`).
2. Set `NVIDIA_API_KEY` in `.env.local` (server-side only).
3. Verify the active Nemotron model IDs on NVIDIA NIM (`NVIDIA_MODEL_PRO`, `NVIDIA_MODEL_FAST`), since NVIDIA periodically deprecates older model revisions.
4. *(Optional)* To enable Image Studio, set `IMAGE_PROVIDER=nvidia`, `IMAGE_API_KEY=<nvapi-or-provider-key>`, `IMAGE_BASE_URL=https://ai.api.nvidia.com/v1/genai`, and `IMAGE_MODEL=black-forest-labs/flux.1-dev` (or switch to `IMAGE_PROVIDER=stability` with a Stability AI key). Review NVIDIA NIM / Stability acceptable-use policies before exposing image generation to end users.

---

## First Admin Bootstrap

Quintech AI never auto-promotes the first signed-up user. After registering your owner account, grant admin access manually:

1. **One-time Node script** (requires `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`):
   ```bash
   node scripts/bootstrap-admin.mjs --email owner@example.com --role super_admin
   ```
2. **Or via Supabase SQL Editor:**
   ```sql
   insert into public.admin_users (user_id, role)
   select id, 'super_admin' from auth.users where email = 'owner@example.com'
   on conflict (user_id) do nothing;
   ```

---

## Vercel Deployment Checklist

1. Import the repository into [Vercel](https://vercel.com/new).
2. Set every required environment variable in **Project Settings → Environment Variables** (`NVIDIA_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_APP_URL`, plus optional `IMAGE_*` vars).
3. Ensure `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` belong to your production Supabase instance (with migrations + seed applied).
4. Add your production domain `/auth/callback` and `/auth/confirm` URLs in Supabase Redirect URLs.
5. Deploy (`npm run build` / Vercel Next.js builder). All SSE and file endpoints specify `runtime = "nodejs"`.

---

## Features Requiring Extra API Keys or Paid Tiers

- **Live NVIDIA Nemotron Chat, Studios JSON & File Analysis:** requires `NVIDIA_API_KEY` (NVIDIA NIM free/developer credits or enterprise inference tier).
- **Image Studio (`/studios/image`):** requires enabling `IMAGE_PROVIDER=nvidia` or `stability` with an `IMAGE_API_KEY` (NVIDIA NIM image credits or Stability AI paid API credits).
- **Authentication, Quotas, Cloud History, Private Storage & Admin Console:** requires a Supabase project (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`); high traffic or large private storage volumes require Supabase Pro.
- **Google OAuth:** requires Google Cloud OAuth 2.0 credentials configured inside Supabase Auth.
- **Production Hosting & Higher Timeouts:** 30–90s LLM streaming and multi-sheet/document generation benefit from Vercel Pro serverless function timeouts if long Nemotron prompts are used.

---

## Security Architecture & Verification

- **Database RLS & Column Guards:** RLS enabled on every application and storage table; users cannot mutate `profiles.plan`, `profiles.status`, `admin_users`, `plan_limits`, or `admin_audit_log`.
- **Server-Side Authorization:** `proxy.ts` gates `/chat`, `/dashboard`, `/account`, `/studios/*`, `/admin`; every route re-verifies JWT via `supabase.auth.getUser()` and checks `profiles.status !== 'suspended'`.
- **HTTP Security Headers:** Configured in [`next.config.ts`](./next.config.ts) (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-DNS-Prefetch-Control`).
- **Verification Scripts** (uses local PostgreSQL 17, Node, and Next.js):
  ```bash
  bash scripts/verify-all.sh
  ```
  Individual suites:
  - `bash scripts/test-rls.sh` — multi-user RLS isolation & privilege escalation protection
  - `bash scripts/test-quotas.sh` — atomic quotas, concurrent reservation race test, refund on failure, burst rate limiter
  - `bash scripts/test-storage-rls.sh` — private bucket path enforcement & cross-user storage isolation
  - `bash scripts/test-admin.sh` — non-admin table/mutation denial & `ACCOUNT_SUSPENDED` enforcement
