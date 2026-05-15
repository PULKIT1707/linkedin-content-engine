# LinkedIn Content Engine

An end-to-end AI content pipeline that turns a topic (or nothing at all) into a polished, scored, and published LinkedIn post — without leaving a single dashboard.

Built on a **GPT-4o agentic tool-use loop**, **Supabase Edge Functions**, and **React + Tailwind**. Every API secret stays server-side. The browser never touches OpenAI, LinkedIn, Notion, or Google directly.

---

## How it works

```
Browser (React)
    │
    │  POST /generate
    ▼
Supabase Edge Function  ──────────────────────────────────────┐
    │                                                          │
    │  GPT-4o (tool_choice loop)                              │
    ├──▶ web_search()      → Google News RSS + HackerNews     │
    ├──▶ fetch_notion_brief() → Notion API                    │
    ├──▶ fetch_gdrive_doc()   → Google Drive API              │
    └──▶ save_draft_to_notion() → Notion content calendar     │
                                                              │
    Draft → Self-score (1–10) → Revise → Finalize            │
    Broadcast stage via Supabase Realtime ────────────────────┘
    │
    ▼
Supabase Postgres  (content_drafts, generation_history, scheduled_posts)
```

GPT-4o runs the full pipeline **agentic-style**: it fetches source material, drafts the post, scores it harshly against its own rubric, rewrites based on the critique, then outputs a structured JSON result. The frontend receives real-time stage updates via Supabase Realtime broadcast — not a fake ticker.

---

## Feature set

### Content generation
- **5 content skills** — Trending AI Topic, Thought Leadership, Industry Insight, Job Post, Personal Story
- Each skill has a battle-tested 400-word system prompt with writing rules, banned phrases, scoring criteria, and hashtag strategy (12–15 per post)
- Skills that need live data (`trending-ai`, `industry-insight`) **force** `tool_choice: web_search` on the first GPT-4o call — the AI cannot skip the search and write from its April 2024 training cutoff

### Multi-source trending search (no API keys)
The `web-search` Edge Function aggregates three free sources in parallel:

| Source | Signal |
|---|---|
| Google News RSS | Mainstream media coverage on the topic |
| HackerNews top stories | What tech founders/engineers are actively discussing |
| Reddit r/artificial + r/MachineLearning (RSS) | AI community pulse |

Results are interleaved and passed to GPT-4o as grounding context before any writing begins.

### Voice DNA
Paste 5–10 of your best LinkedIn posts. GPT-4o analyzes sentence structure, opening patterns, vocabulary register, emoji usage, and how you close. The extracted voice fingerprint is saved to your profile and injected into every future generation so content sounds like you, not like ChatGPT.

### AI Edit Assist
One-click post-generation edits without regenerating from scratch:
- **Shorten** — under 150 words, hook and punch preserved
- **Stronger hook** — rewrites only the first 1–2 lines
- **Make casual** — dials down professional register
- **Add data** — searches for a real stat, weaves it in
- **Custom** — free-text instruction, applied in a single GPT-4o call

### Content Pillars + Dashboard intelligence
Define 3–5 content pillars (e.g. "AI Tools", "Hiring Strategy", "Career Lessons"). The Dashboard:
- Tracks posts per pillar for the current week with a coverage bar chart
- Identifies the most overdue pillar
- Searches trending headlines for that pillar's keywords and surfaces 3 specific topic ideas with opening hooks — one click pre-fills the generator

### Week Planner
Generate a full Mon–Fri content week in one shot. Each day slot has an independent skill picker, pillar selector, and optional topic hint. All 5 posts generate in parallel. A "Schedule all" button inserts them into `scheduled_posts` at 9 AM Mon–Fri.

### Real-time pipeline status
The `generate` Edge Function broadcasts stage events over Supabase Realtime:

```
Drafting → Searching web → Drafting → Scoring → Finalizing
```

The frontend subscribes on channel `generation:{user_id}` before the HTTP call — stages update as the backend actually progresses, not on a fake interval.

### LinkedIn publishing
Full OAuth 2.0 flow. Tokens stored server-side in `oauth_tokens` (never in the browser). Supports publish-now and scheduled publishing via `scheduled_posts`. `post-to-linkedin` Edge Function handles token exchange and UGC post creation.

### Notion + Google Drive integration
- Read content briefs from Notion pages (GPT-4o calls `fetch_notion_brief` as a tool)
- Read Google Docs as source material (`fetch_gdrive_doc`)
- Save finalized drafts back to a Notion content calendar database

---

## Stack

| Layer | Technology |
|---|---|
| Frontend | Vite + React 18 + Tailwind CSS |
| Routing | react-router-dom v6 |
| Backend | Supabase Edge Functions (Deno runtime) |
| Database | Supabase Postgres + Row-Level Security |
| Auth | Supabase Auth (email) |
| AI | OpenAI GPT-4o with function calling |
| Realtime | Supabase Realtime (Broadcast channel) |
| Integrations | LinkedIn API, Notion API, Google Drive API |

---

## Project structure

```
├── src/
│   ├── pages/
│   │   ├── Dashboard.jsx        # Stats, pillar coverage, topic suggestions
│   │   ├── ContentCreator.jsx   # Generator + AI Edit Assist bar
│   │   ├── WeekPlanner.jsx      # 5-slot parallel week generation
│   │   ├── ScheduleManager.jsx  # View/cancel/publish scheduled posts
│   │   └── Settings.jsx         # Profile, Voice DNA, Content Pillars, integrations
│   ├── skills/
│   │   ├── registry.js          # Singleton Map<skillId, SkillDefinition>
│   │   ├── trendingAI.js        # Forces web_search, 2-pass research
│   │   ├── thoughtLeadership.js # Contrarian POV format, must cite real event
│   │   ├── industryInsight.js   # Data journalism style, real stats only
│   │   ├── jobPost.js           # Opens with impact, not requirements
│   │   └── personalStory.js     # Strict 3-act: setup → turn → lesson
│   └── hooks/
│       ├── useGeneration.js     # Calls /generate, subscribes to Realtime stages
│       └── useDrafts.js         # content_drafts + generation_history queries
│
└── supabase/
    ├── functions/
    │   ├── generate/            # Agentic loop — forces web_search for search skills
    │   ├── web-search/          # Google News + HackerNews + Reddit aggregator
    │   ├── edit-draft/          # Single-call targeted rewrites (no tool loop)
    │   ├── analyze-voice/       # Extracts voice fingerprint from sample posts
    │   ├── suggest-topics/      # Pillar coverage + trending topic suggestions
    │   ├── post-to-linkedin/    # OAuth callback + UGC post creation
    │   ├── notion-bridge/       # Read pages + write calendar entries
    │   └── gdrive-bridge/       # Read Google Docs as plain text
    └── migrations/
        └── 001_initial_schema.sql
```

---

## Key architectural decisions

**Why the system prompt lives in the DB, not just in JS**
`src/skills/*.js` files drive the UI (skill picker labels, descriptions). But `generate` Edge Function loads the system prompt from the `skill_configs` Postgres table at runtime. This means you can update prompts without redeploying frontend code. When changing a skill prompt, update both the JS file and the DB row.

**Why `tool_choice` is forced for trending skills**
With `tool_choice: 'auto'`, GPT-4o sometimes writes from its training data rather than calling `web_search`. For `trending-ai` and `industry-insight`, the first call forces `{ type: 'function', function: { name: 'web_search' } }`. Subsequent loop calls revert to `'auto'`.

**Why no API key is needed for web search**
The `web-search` function uses Google News RSS and the HackerNews Firebase API — both are public and free. Reddit's JSON API is blocked on Deno Deploy's IP range, so Reddit hot posts are fetched via the public RSS/Atom feed instead.

**Why `oauth_tokens` is never readable by the client**
RLS on `oauth_tokens` has `qual: false` — the table is completely inaccessible to the browser. Connection status is exposed via a `get_connected_services()` SECURITY DEFINER RPC that returns only service names, not tokens.

---

## Setup

### 1. Clone and install

```bash
git clone https://github.com/PULKIT1707/linkedin-content-engine.git
cd linkedin-content-engine
npm install
```

### 2. Create a Supabase project

Create a new project at [supabase.com](https://supabase.com), then run the migration:

```bash
# Paste contents of supabase/migrations/001_initial_schema.sql
# into the Supabase SQL editor and execute
```

Then seed the `trending-ai` skill (not in the migration):

```sql
INSERT INTO skill_configs (skill_id, name, description, system_prompt, max_tokens, temperature)
VALUES (
  'trending-ai', 'Trending AI Topic',
  'Auto-finds what''s hot in AI right now and writes a humanized post with hashtags.',
  '<paste systemPrompt from src/skills/trendingAI.js>',
  1800, 0.8
);
```

### 3. Configure environment

```bash
cp .env.example .env.local
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from
# Supabase Dashboard → Settings → API
```

### 4. Set Edge Function secrets

In Supabase Dashboard → Edge Functions → Secrets:

```
OPENAI_API_KEY         sk-...
LINKEDIN_CLIENT_ID     (from LinkedIn Developer Portal)
LINKEDIN_CLIENT_SECRET
NOTION_INTEGRATION_TOKEN  (optional)
GOOGLE_CLIENT_ID          (optional)
GOOGLE_CLIENT_SECRET      (optional)
```

### 5. LinkedIn OAuth setup

In the [LinkedIn Developer Portal](https://developer.linkedin.com):
- Add products: **Sign In with LinkedIn using OpenID Connect** + **Share on LinkedIn**
- Authorized redirect URL: `http://localhost:3000/settings`

### 6. Run

```bash
npm run dev   # http://localhost:3000
```

---

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | `.env.local` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | `.env.local` | Public anon key (safe in browser) |
| `VITE_LINKEDIN_CLIENT_ID` | `.env.local` | LinkedIn OAuth client ID |
| `OPENAI_API_KEY` | Supabase secret | GPT-4o API calls |
| `LINKEDIN_CLIENT_SECRET` | Supabase secret | Token exchange (server-side only) |
| `NOTION_INTEGRATION_TOKEN` | Supabase secret | Read/write Notion pages |
| `GOOGLE_CLIENT_ID/SECRET` | Supabase secret | Google Drive OAuth |

No OpenAI key, no LinkedIn secret, no Notion token ever reaches the browser.

---

## Database schema (summary)

```sql
profiles           -- user settings, voice_notes, content_pillars (jsonb)
skill_configs      -- system prompts, temperature, max_tokens per skill
content_drafts     -- generated posts with stage, pillar, metadata.score
generation_history -- token usage per run (input, output, tool_calls)
scheduled_posts    -- pending/posted LinkedIn posts with scheduled_at
oauth_tokens       -- LinkedIn/Google/Notion tokens (RLS: client cannot read)
```

All tables have RLS enabled. `oauth_tokens` is read-only via `get_connected_services()` SECURITY DEFINER RPC.
