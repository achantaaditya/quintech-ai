# QUINTECH AI

**QUINTECH AI** is an immersive 3D cosmic AI chatbot experience built by **Quintech Technologies**. Combining the clarity and speed of Claude/ChatGPT with a reactive Three.js / React Three Fiber universe, custom GLSL plasma shaders, glassmorphic surfaces, and provider-agnostic SSE streaming.

---

## Key Features

- **3D Cosmic Environment & Reactive AI Core**
  - Custom GLSL vertex & fragment shaders for the **Quintech AI Core** with animated 3D simplex noise, Fresnel rim luminescence, crystalline geodesic cage, orbital gyro rings, and particle streams.
  - Real-time state reactivity: gentle idle pulse, high-energy violet/gold flux while **thinking**, and cyan harmonic ripples while **streaming**.
  - Smooth cinematic camera fly-through from the 3D Hero showcase (`QUINTECH AI` 3D typography + parallax) into the Chat workspace.
  - Performance safeguards: lazy-loaded WebGL bundle (`ssr: false`), DPR capping, Low/Medium/High quality presets, and automatic 2D cosmic fallback when `prefers-reduced-motion` is enabled or WebGL is unavailable.

- **Full-Featured AI Chat Experience**
  - Real-time SSE token streaming with abort/stop support.
  - Full GitHub-Flavored Markdown rendering with syntax-highlighted code blocks, language badges, one-click Copy, and XSS sanitization.
  - Conversation sidebar: New Chat, real-time search (`Ctrl+K` / `⌘K`), inline rename, delete, and responsive mobile drawer.
  - Message actions: Copy, Regenerate, Edit & Resend user messages, Thumbs Up/Down feedback, and Text-to-Speech readout.
  - Multimodal attachments: Drag-and-drop or file picker for images and source/text files.
  - Voice input via the Web Speech API.
  - Personas / Models (`Quintech Pro`, `Quintech Fast`, `Quintech Architect`, `Quintech Oracle`) wired to configurable server-side foundation models.
  - Cosmic Dark (default) & Aurora Light themes, typography scale, and Settings modal.

- **Provider-Agnostic Backend & Supabase Persistence**
  - Switch between **NVIDIA Nemotron**, **Google Gemini**, **Anthropic Claude**, and **OpenAI** via server environment variables only—zero API keys exposed to the browser.
  - Includes a built-in **Quintech Demo Core** streaming mode when no external LLM key is configured so the app works immediately out of the box.
  - **Supabase (Postgres + Auth)** support for Email/Password and Google OAuth sign-in with strict Row-Level Security (RLS), plus automatic Guest Mode via `localStorage`.

---

## Quick Start

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Environment Variables

Configure these in `.env.local` (and in Vercel Project Settings for production):

| Variable | Required | Description |
| --- | --- | --- |
| `LLM_PROVIDER` | No | `auto` (default), `nvidia`, `gemini`, `anthropic`, or `openai` |
| `NVIDIA_API_KEY` | No | Server-side NVIDIA NIM API key |
| `NVIDIA_BASE_URL` | No | OpenAI-compatible NVIDIA endpoint (default: `https://integrate.api.nvidia.com/v1`) |
| `NVIDIA_MODEL_PRO` | No | Pro / Architect / Oracle model (default: `nvidia/nemotron-3-ultra-550b-a55b`) |
| `NVIDIA_MODEL_FAST` | No | Fast tier model (e.g. `nvidia/nemotron-3-nano-30b-a3b`) |
| `GEMINI_API_KEY` | No | Server-side Google Gemini API key |
| `GEMINI_MODEL_FAST` | No | Fast tier model (default: `gemini-2.5-flash`) |
| `GEMINI_MODEL_PRO` | No | Pro tier model (default: `gemini-2.5-pro`) |
| `ANTHROPIC_API_KEY` | No | Server-side Anthropic Claude API key |
| `ANTHROPIC_MODEL_FAST` | No | Fast tier model (default: `claude-3-5-haiku-latest`) |
| `ANTHROPIC_MODEL_PRO` | No | Pro tier model (default: `claude-3-7-sonnet-latest`) |
| `OPENAI_API_KEY` | No | Server-side OpenAI API key |
| `OPENAI_MODEL_FAST` | No | Fast tier model (default: `gpt-4o-mini`) |
| `OPENAI_MODEL_PRO` | No | Pro tier model (default: `gpt-4o`) |
| `NEXT_PUBLIC_SUPABASE_URL` | No | Supabase project URL (enables cloud auth & history) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | No | Supabase publishable / anon key |
| `NEXT_PUBLIC_APP_URL` | No | Canonical URL (e.g. `https://quintech-ai.vercel.app`) |
| `RATE_LIMIT_MAX_REQUESTS` | No | Requests per window per IP (default: `30`) |
| `RATE_LIMIT_WINDOW_MS` | No | Rate limit window in ms (default: `60000`) |

---

## Supabase Setup (Database & Auth)

1. Create a project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in your Supabase Dashboard and execute the full contents of [`supabase/schema.sql`](./supabase/schema.sql):
   - Creates `public.profiles`, `public.conversations`, and `public.messages` tables.
   - Adds performance indexes on `(user_id, updated_at desc)` and `(conversation_id, created_at asc)`.
   - Enables Row-Level Security (RLS) on every table using `TO authenticated` and `(select auth.uid()) = user_id`.
   - Sets up `updated_at` triggers and automatic profile creation on user signup.
3. In **Authentication → Providers**, enable **Email** and optionally **Google** (add `https://your-domain.com/auth/callback` and `http://localhost:3000/auth/callback` to Redirect URLs).
4. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to `.env.local`.

---

## Deploying to Vercel

1. Push this repository to GitHub, GitLab, or Bitbucket.
2. Import the project into [Vercel](https://vercel.com/new).
3. Add your desired environment variables from `.env.example` under **Project Settings → Environment Variables**.
4. Click **Deploy**. Next.js App Router SSE routes (`/api/chat`) use the Node.js runtime with streaming enabled out of the box.

---

## Architecture

```
├── 3d/                  # R3F SceneCanvas, AICore, HeroLogo3D, CosmicStarfield, GLSL shaders, 2D fallback
├── app/
│   ├── api/chat/        # Rate-limited, sanitized SSE streaming endpoint
│   ├── api/health/      # Provider & Supabase capability check
│   └── auth/callback/   # Supabase OAuth PKCE callback route
├── components/
│   ├── chat/            # ChatWorkspace, ChatInput, MessageBubble, MarkdownRenderer, SuggestedPrompts
│   ├── layout/          # HeroLanding, Sidebar, HeaderBar
│   ├── modals/          # SettingsModal, AuthModal, SearchModal
│   └── ui/              # GlassPanel
├── hooks/               # useConversations, useChatStream, useSpeech, useSettings, useDeviceTier
├── lib/
│   ├── llm/             # Provider-agnostic streaming adapters + input sanitizer + rate limiter
│   └── supabase/        # Browser/Server SSR clients + dual cloud/guest persistence layer
└── supabase/schema.sql  # Postgres tables, indexes, triggers, and RLS policies
```
