# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # Start dev server at http://localhost:3000 (port is pinned — do not change)
npm run build    # Production build
npm run preview  # Preview production build
```

There are no tests or linters configured.

**Deploying Edge Functions** (via Supabase MCP `deploy_edge_function` tool):
- Project ID: `gzvwvqvudwezmvfmjplb`
- All functions live in `supabase/functions/<name>/index.ts`
- Use `verify_jwt: true` on all functions except `web-search`

**DB changes** — use `apply_migration` (DDL) or `execute_sql` (queries) via Supabase MCP. No local Supabase CLI is set up.

## Architecture

### Frontend (Vite + React + Tailwind)

```
src/
  App.jsx              # Routes: / dashboard  /create  /plan  /schedule  /settings
  context/AuthContext  # Supabase auth state; useAuth() hook
  lib/supabase.js      # Singleton client (null-safe when env vars absent)
  skills/              # Skill registry (see below)
  hooks/
    useGeneration.js   # Calls /generate Edge Function; subscribes to Realtime stage broadcasts
    useDrafts.js       # content_drafts + generation_history queries
  pages/               # One file per route; pages call Edge Functions directly via fetch()
  components/common/   # Button, Card, Header, Sidebar, Layout
```

The app shows a setup screen when `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are missing — no auth calls are made until configured.

### Skill Registry (`src/skills/`)

Each skill is a class extending `BaseSkill` with `id`, `name`, `description`, `systemPrompt`, and `tools` fields. Skills are registered in `registry.js` and loaded by the frontend — but the **actual system prompt used at generation time comes from the `skill_configs` DB table**, not from the JS class. The JS objects drive the UI (skill picker labels, descriptions). When you update a skill prompt, update **both** the JS file and the DB row via `execute_sql`.

### Edge Functions (`supabase/functions/`, Deno runtime)

| Function | Purpose |
|---|---|
| `generate` | Main agentic pipeline — GPT-4o tool-use loop, broadcasts Realtime stage updates, saves to `content_drafts` + `generation_history` |
| `edit-draft` | Single GPT-4o call for inline edits (shorten, casual, hook, data, custom) |
| `analyze-voice` | Extracts voice fingerprint from pasted posts → saves to `profiles.voice_notes` |
| `suggest-topics` | Finds overdue content pillar, searches Google News RSS, returns 3 topic ideas |
| `web-search` | Google News RSS parser — no API key required |
| `post-to-linkedin` | LinkedIn OAuth callback + UGC post publishing |
| `notion-bridge` | Read Notion pages + create content calendar entries |
| `gdrive-bridge` | Read Google Docs as plain text |

All functions use `npm:openai` and `npm:@supabase/supabase-js` imports (Deno npm specifiers).

**Realtime pipeline status**: `generate` broadcasts stage events (`Drafting`, `Fetching brief`, `Searching web`, `Scoring`, `Finalizing`) via `POST /realtime/v1/api/broadcast` using the service role key. The frontend subscribes on channel `generation:{user_id}` before calling the function.

### Database Schema (key tables)

- `profiles` — per-user settings: `linkedin_headline`, `industry`, `voice_notes` (voice DNA), `notion_database_id`, `content_pillars` (jsonb array of `{name, description, keywords}`)
- `skill_configs` — skill system prompts and generation parameters; seeded once, updated via SQL
- `content_drafts` — generated posts with `stage`, `pillar`, `metadata.score`
- `generation_history` — token usage per generation (used for Dashboard stats)
- `scheduled_posts` — pending/posted LinkedIn posts with `scheduled_at`
- `oauth_tokens` — LinkedIn/Google/Notion tokens stored server-side; **RLS blocks all client reads**

**RLS note**: `oauth_tokens` has `qual: false` RLS — client can never read it. Connection status is exposed via the `get_connected_services()` SECURITY DEFINER RPC.

### Environment Variables

**Frontend** (`.env.local`):
```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_LINKEDIN_CLIENT_ID=
VITE_GOOGLE_CLIENT_ID=   # optional, for Google Drive
```

**Edge Functions** (Supabase secrets — set via Dashboard → Edge Functions → Secrets):
```
OPENAI_API_KEY
LINKEDIN_CLIENT_ID
LINKEDIN_CLIENT_SECRET
NOTION_INTEGRATION_TOKEN  # optional
GOOGLE_CLIENT_ID          # optional
GOOGLE_CLIENT_SECRET      # optional
```

### LinkedIn OAuth

- Redirect URI registered in LinkedIn developer portal: `http://localhost:3000/settings`
- OAuth state parameter `state=linkedin` (not query params) to detect the callback in Settings.jsx
- Token exchange passes `redirect_uri` from the frontend in the request body — the Edge Function does not reconstruct it from env vars
