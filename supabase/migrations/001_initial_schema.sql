-- Enable UUID generation
create extension if not exists "pgcrypto";

-- ─── profiles ────────────────────────────────────────────────────────────────
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  linkedin_headline text,
  industry text,
  voice_notes text,
  notion_database_id text,
  gdrive_folder_id text,
  created_at timestamptz default now()
);

alter table profiles enable row level security;
create policy "Users can manage their own profile"
  on profiles for all using (auth.uid() = id);

-- Auto-create profile on signup
create or replace function handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ─── skill_configs ────────────────────────────────────────────────────────────
create table skill_configs (
  skill_id text primary key,
  name text not null,
  description text,
  system_prompt text not null,
  pipeline_steps jsonb not null default '["draft","score","revise","finalize"]',
  temperature numeric default 0.7,
  max_tokens integer default 1000,
  enabled boolean default true,
  created_at timestamptz default now()
);

-- skill_configs is read-only for users (admins manage via dashboard)
alter table skill_configs enable row level security;
create policy "All authenticated users can read skills"
  on skill_configs for select using (auth.role() = 'authenticated');

-- Seed starter skills
insert into skill_configs (skill_id, name, description, system_prompt, pipeline_steps) values
(
  'thought-leadership',
  'Thought Leadership',
  'Share bold perspectives and forward-looking industry insights.',
  'You are a LinkedIn thought leadership ghostwriter. Write posts that are bold, specific, and draw on real industry dynamics. Avoid generic advice. Use short paragraphs. No hashtag spam. End with a question that invites discussion.',
  '["draft","score","revise","finalize"]'
),
(
  'job-post',
  'Job Post',
  'Attract top recruiter and talent-acquisition candidates.',
  'You are a recruiter-focused LinkedIn ghostwriter. Write job posts that lead with impact (what the hire will achieve), not requirements. Make the role sound like an opportunity, not a checklist. Be specific about team, mission, and growth.',
  '["draft","score","revise","finalize"]'
),
(
  'industry-insight',
  'Industry Insight',
  'Synthesize news, data, and trends into a sharp take.',
  'You are a LinkedIn industry analyst ghostwriter. Take a news item or trend and write a crisp post: what happened, why it matters, and what smart professionals should do about it. Back claims with numbers when possible. Stay under 250 words.',
  '["draft","score","revise","finalize"]'
),
(
  'personal-story',
  'Personal Story',
  'Share a career moment that teaches a lesson.',
  'You are a LinkedIn storytelling ghostwriter. Turn a career experience into a post that follows: hook → situation → conflict/lesson → insight → call to action. Make it human and specific. No corporate-speak. First person.',
  '["draft","score","revise","finalize"]'
);

-- ─── content_drafts ──────────────────────────────────────────────────────────
create table content_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete cascade,
  skill_id text references skill_configs(skill_id),
  stage text check (stage in ('draft','scored','revised','finalized')) default 'draft',
  content text not null default '',
  metadata jsonb,
  notion_page_id text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table content_drafts enable row level security;
create policy "Users can manage their own drafts"
  on content_drafts for all using (auth.uid() = user_id);

create index on content_drafts (user_id, created_at desc);

-- ─── generation_history ──────────────────────────────────────────────────────
create table generation_history (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid references content_drafts(id) on delete cascade,
  step_name text not null,
  input_tokens integer default 0,
  output_tokens integer default 0,
  cache_read_tokens integer default 0,
  cache_creation_tokens integer default 0,
  tool_calls jsonb,
  output text,
  created_at timestamptz default now()
);

alter table generation_history enable row level security;
create policy "Users can read their own generation history"
  on generation_history for select
  using (
    exists (
      select 1 from content_drafts
      where content_drafts.id = generation_history.draft_id
      and content_drafts.user_id = auth.uid()
    )
  );

create policy "Edge functions can insert generation history"
  on generation_history for insert
  with check (true);

create index on generation_history (draft_id, created_at desc);

-- ─── scheduled_posts ─────────────────────────────────────────────────────────
create table scheduled_posts (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid references content_drafts(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  scheduled_at timestamptz not null,
  status text check (status in ('pending','posted','failed')) default 'pending',
  posted_at timestamptz,
  linkedin_post_id text,
  created_at timestamptz default now()
);

alter table scheduled_posts enable row level security;
create policy "Users can manage their own scheduled posts"
  on scheduled_posts for all using (auth.uid() = user_id);

create index on scheduled_posts (user_id, scheduled_at);

-- ─── oauth_tokens ────────────────────────────────────────────────────────────
create table oauth_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete cascade,
  service text check (service in ('linkedin','google','notion')) not null,
  access_token text not null,
  refresh_token text,
  expires_at timestamptz,
  unique(user_id, service)
);

alter table oauth_tokens enable row level security;
-- Tokens are only accessed by edge functions (service role), never by clients
create policy "No client access to oauth tokens"
  on oauth_tokens for all using (false);
