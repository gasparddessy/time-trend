-- Humanity Curve shared public trend library & rate-limit schema for Supabase Postgres

create table if not exists public.trends (
  id text primary key,
  name text not null,
  unit text not null,
  short_unit text not null,
  description text not null default '',
  color text not null,
  marker text not null check (marker in ('circle', 'diamond', 'triangle', 'square')),
  is_custom boolean not null default true,
  default_active boolean not null default false,
  status text not null default 'approved',
  points jsonb not null,
  sources jsonb,
  created_at timestamptz not null default now()
);

-- Safe idempotent upgrade for existing installations
alter table public.trends
  add column if not exists status text not null default 'approved';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'trends_status_check'
      and conrelid = 'public.trends'::regclass
  ) then
    alter table public.trends
      add constraint trends_status_check
      check (status in ('pending', 'approved', 'rejected'));
  end if;
end $$;

create index if not exists trends_created_at_idx on public.trends (is_custom asc, created_at asc);
create index if not exists trends_status_idx on public.trends (status, is_custom asc, created_at asc);

alter table public.trends enable row level security;

drop policy if exists "Public read trends" on public.trends;
create policy "Public read trends"
  on public.trends
  for select
  using (status = 'approved');

-- Shared serverless rate-limit + daily AI spend cap store
create table if not exists public.api_rate_limits (
  bucket_key text primary key,
  count integer not null default 0,
  reset_at timestamptz not null
);

alter table public.api_rate_limits enable row level security;

-- Atomic check-and-increment across per-IP minute, per-IP day, and global UTC day caps
create or replace function public.consume_ai_rate_limit(
  p_ip text,
  p_per_min integer default 5,
  p_per_day integer default 30,
  p_global_day integer default 200
)
returns table (
  allowed boolean,
  reason text,
  retry_after_seconds integer,
  remaining integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_next_min timestamptz := v_now + interval '60 seconds';
  v_next_day timestamptz := date_trunc('day', v_now at time zone 'utc') at time zone 'utc' + interval '1 day';
  v_min_key text := 'ip_min:' || coalesce(nullif(trim(p_ip), ''), 'unknown');
  v_day_key text := 'ip_day:' || coalesce(nullif(trim(p_ip), ''), 'unknown');
  v_global_key text := 'global_day';
  v_min_count integer := 0;
  v_min_reset timestamptz := v_next_min;
  v_day_count integer := 0;
  v_day_reset timestamptz := v_next_day;
  v_global_count integer := 0;
  v_global_reset timestamptz := v_next_day;
begin
  -- Ensure bucket rows exist so FOR UPDATE locks them atomically in deterministic order
  insert into public.api_rate_limits (bucket_key, count, reset_at)
  values
    (v_global_key, 0, v_next_day),
    (v_day_key, 0, v_next_day),
    (v_min_key, 0, v_next_min)
  on conflict (bucket_key) do nothing;

  select r.count, r.reset_at into v_global_count, v_global_reset
  from public.api_rate_limits r
  where r.bucket_key = v_global_key
  for update;

  select r.count, r.reset_at into v_day_count, v_day_reset
  from public.api_rate_limits r
  where r.bucket_key = v_day_key
  for update;

  select r.count, r.reset_at into v_min_count, v_min_reset
  from public.api_rate_limits r
  where r.bucket_key = v_min_key
  for update;

  if v_global_reset <= v_now then
    v_global_count := 0;
    v_global_reset := v_next_day;
  end if;

  if v_day_reset <= v_now then
    v_day_count := 0;
    v_day_reset := v_next_day;
  end if;

  if v_min_reset <= v_now then
    v_min_count := 0;
    v_min_reset := v_next_min;
  end if;

  -- Check global daily cap first
  if v_global_count >= p_global_day then
    return query select
      false,
      'global_day'::text,
      greatest(1, ceil(extract(epoch from (v_global_reset - v_now)))::integer),
      0;
    return;
  end if;

  -- Check per-IP daily cap
  if v_day_count >= p_per_day then
    return query select
      false,
      'ip_day'::text,
      greatest(1, ceil(extract(epoch from (v_day_reset - v_now)))::integer),
      0;
    return;
  end if;

  -- Check per-IP minute cap
  if v_min_count >= p_per_min then
    return query select
      false,
      'ip_minute'::text,
      greatest(1, ceil(extract(epoch from (v_min_reset - v_now)))::integer),
      0;
    return;
  end if;

  -- All checks passed: increment all three buckets
  update public.api_rate_limits
    set count = v_global_count + 1, reset_at = v_global_reset
    where bucket_key = v_global_key;

  update public.api_rate_limits
    set count = v_day_count + 1, reset_at = v_day_reset
    where bucket_key = v_day_key;

  update public.api_rate_limits
    set count = v_min_count + 1, reset_at = v_min_reset
    where bucket_key = v_min_key;

  return query select
    true,
    'ok'::text,
    0,
    least(
      greatest(0, p_per_min - (v_min_count + 1)),
      greatest(0, p_per_day - (v_day_count + 1)),
      greatest(0, p_global_day - (v_global_count + 1))
    );
end;
$$;

-- Cached AI & human curated stories for gallery, sharing, and fast repeat visits
create table if not exists public.stories (
  id text primary key,
  trend_ids text[] not null,
  time_window text not null default 'full',
  story_json jsonb not null,
  source text not null default 'ai' check (source in ('human', 'ai')),
  status text not null default 'auto' check (status in ('auto', 'approved', 'featured', 'rejected')),
  share_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists stories_status_shares_idx
  on public.stories (status, share_count desc, created_at desc);

alter table public.stories enable row level security;

drop policy if exists "Public read stories" on public.stories;
create policy "Public read stories"
  on public.stories
  for select
  using (status in ('auto', 'approved', 'featured'));

create or replace function public.increment_story_share(p_id text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.stories
    set share_count = share_count + 1
    where id = p_id;
$$;

-- Phase 7: Automatic combination memory & interest ranking (no personal data stored)
create table if not exists public.combo_stats (
  combo_key text primary key,
  trend_ids text[] not null,
  time_window text not null default 'full',
  y_mode text not null default 'multi',
  story_id text,
  view_count integer not null default 0,
  explore_count integer not null default 0,
  studio_count integer not null default 0,
  share_count integer not null default 0,
  link_open_count integer not null default 0,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists combo_stats_last_seen_idx
  on public.combo_stats (last_seen_at desc);

alter table public.combo_stats enable row level security;

drop policy if exists "Public read combo_stats" on public.combo_stats;
create policy "Public read combo_stats"
  on public.combo_stats
  for select
  using (true);

create or replace function public.increment_combo_stat(
  p_combo_key text,
  p_trend_ids text[],
  p_time_window text,
  p_y_mode text,
  p_event text,
  p_story_id text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.combo_stats (
    combo_key,
    trend_ids,
    time_window,
    y_mode,
    story_id,
    view_count,
    explore_count,
    studio_count,
    share_count,
    link_open_count,
    first_seen_at,
    last_seen_at
  )
  values (
    p_combo_key,
    p_trend_ids,
    coalesce(nullif(trim(p_time_window), ''), 'full'),
    coalesce(nullif(trim(p_y_mode), ''), 'multi'),
    p_story_id,
    case when p_event = 'view' then 1 else 0 end,
    case when p_event = 'explore' then 1 else 0 end,
    case when p_event = 'studio' then 1 else 0 end,
    case when p_event = 'share' then 1 else 0 end,
    case when p_event = 'link_open' then 1 else 0 end,
    now(),
    now()
  )
  on conflict (combo_key) do update set
    story_id = coalesce(excluded.story_id, public.combo_stats.story_id),
    view_count = public.combo_stats.view_count + case when p_event = 'view' then 1 else 0 end,
    explore_count = public.combo_stats.explore_count + case when p_event = 'explore' then 1 else 0 end,
    studio_count = public.combo_stats.studio_count + case when p_event = 'studio' then 1 else 0 end,
    share_count = public.combo_stats.share_count + case when p_event = 'share' then 1 else 0 end,
    link_open_count = public.combo_stats.link_open_count + case when p_event = 'link_open' then 1 else 0 end,
    last_seen_at = now();
end;
$$;

-- ============================================================================
-- Phase 10 Part A: Daily Card & Dataset Metrics + Popularity Ranking Controls
-- (Do NOT execute on production Supabase without Gaspard's approval)
-- ============================================================================

alter table public.trends
  add column if not exists editorial_rank integer not null default 100,
  add column if not exists pinned boolean not null default false,
  add column if not exists hidden boolean not null default false;

alter table public.stories
  add column if not exists editorial_rank integer not null default 100,
  add column if not exists pinned boolean not null default false,
  add column if not exists hidden boolean not null default false;

create table if not exists public.editorial_controls (
  entity_type text not null check (entity_type in ('card', 'dataset')),
  entity_id text not null,
  editorial_rank integer not null default 100,
  pinned boolean not null default false,
  hidden boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (entity_type, entity_id)
);

alter table public.editorial_controls enable row level security;

create table if not exists public.card_stats_daily (
  card_key text not null,
  day date not null default (now() at time zone 'utc')::date,
  trend_ids text[] not null default '{}',
  impression integer not null default 0,
  view_5s integer not null default 0,
  dwell_seconds integer not null default 0,
  explore integer not null default 0,
  edit integer not null default 0,
  polish integer not null default 0,
  studio integer not null default 0,
  share_link integer not null default 0,
  share_image integer not null default 0,
  save_image integer not null default 0,
  video integer not null default 0,
  remix integer not null default 0,
  link_open integer not null default 0,
  game_played integer not null default 0,
  primary key (card_key, day)
);

create index if not exists card_stats_daily_day_idx
  on public.card_stats_daily (day desc, card_key);

alter table public.card_stats_daily enable row level security;

create table if not exists public.dataset_stats_daily (
  dataset_id text not null,
  day date not null default (now() at time zone 'utc')::date,
  impression integer not null default 0,
  view_5s integer not null default 0,
  dwell_seconds integer not null default 0,
  explore integer not null default 0,
  edit integer not null default 0,
  polish integer not null default 0,
  studio integer not null default 0,
  share_link integer not null default 0,
  share_image integer not null default 0,
  save_image integer not null default 0,
  video integer not null default 0,
  remix integer not null default 0,
  link_open integer not null default 0,
  game_played integer not null default 0,
  primary key (dataset_id, day)
);

create index if not exists dataset_stats_daily_day_idx
  on public.dataset_stats_daily (day desc, dataset_id);

alter table public.dataset_stats_daily enable row level security;

create or replace function public.record_card_metric(
  p_card_key text,
  p_trend_ids text[],
  p_event text,
  p_dwell_seconds integer default 0
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_dwell integer := greatest(0, least(120, coalesce(p_dwell_seconds, 0)));
  v_ds text;
begin
  if p_card_key is null or trim(p_card_key) = '' then
    return;
  end if;

  insert into public.card_stats_daily (
    card_key, day, trend_ids,
    impression, view_5s, dwell_seconds, explore, edit, polish, studio,
    share_link, share_image, save_image, video, remix, link_open, game_played
  ) values (
    trim(p_card_key), v_day, coalesce(p_trend_ids, '{}'),
    case when p_event = 'impression' then 1 else 0 end,
    case when p_event = 'view_5s' then 1 else 0 end,
    case when p_event = 'dwell_seconds' then v_dwell else 0 end,
    case when p_event = 'explore' then 1 else 0 end,
    case when p_event = 'edit' then 1 else 0 end,
    case when p_event = 'polish' then 1 else 0 end,
    case when p_event = 'studio' then 1 else 0 end,
    case when p_event = 'share_link' then 1 else 0 end,
    case when p_event = 'share_image' then 1 else 0 end,
    case when p_event = 'save_image' then 1 else 0 end,
    case when p_event = 'video' then 1 else 0 end,
    case when p_event = 'remix' then 1 else 0 end,
    case when p_event = 'link_open' then 1 else 0 end,
    case when p_event = 'game_played' then 1 else 0 end
  )
  on conflict (card_key, day) do update set
    trend_ids = case when array_length(excluded.trend_ids, 1) > 0 then excluded.trend_ids else card_stats_daily.trend_ids end,
    impression = card_stats_daily.impression + excluded.impression,
    view_5s = card_stats_daily.view_5s + excluded.view_5s,
    dwell_seconds = card_stats_daily.dwell_seconds + excluded.dwell_seconds,
    explore = card_stats_daily.explore + excluded.explore,
    edit = card_stats_daily.edit + excluded.edit,
    polish = card_stats_daily.polish + excluded.polish,
    studio = card_stats_daily.studio + excluded.studio,
    share_link = card_stats_daily.share_link + excluded.share_link,
    share_image = card_stats_daily.share_image + excluded.share_image,
    save_image = card_stats_daily.save_image + excluded.save_image,
    video = card_stats_daily.video + excluded.video,
    remix = card_stats_daily.remix + excluded.remix,
    link_open = card_stats_daily.link_open + excluded.link_open,
    game_played = card_stats_daily.game_played + excluded.game_played;

  if p_trend_ids is not null then
    foreach v_ds in array p_trend_ids loop
      if v_ds is not null and trim(v_ds) <> '' then
        insert into public.dataset_stats_daily (
          dataset_id, day,
          impression, view_5s, dwell_seconds, explore, edit, polish, studio,
          share_link, share_image, save_image, video, remix, link_open, game_played
        ) values (
          trim(v_ds), v_day,
          case when p_event = 'impression' then 1 else 0 end,
          case when p_event = 'view_5s' then 1 else 0 end,
          case when p_event = 'dwell_seconds' then v_dwell else 0 end,
          case when p_event = 'explore' then 1 else 0 end,
          case when p_event = 'edit' then 1 else 0 end,
          case when p_event = 'polish' then 1 else 0 end,
          case when p_event = 'studio' then 1 else 0 end,
          case when p_event = 'share_link' then 1 else 0 end,
          case when p_event = 'share_image' then 1 else 0 end,
          case when p_event = 'save_image' then 1 else 0 end,
          case when p_event = 'video' then 1 else 0 end,
          case when p_event = 'remix' then 1 else 0 end,
          case when p_event = 'link_open' then 1 else 0 end,
          case when p_event = 'game_played' then 1 else 0 end
        )
        on conflict (dataset_id, day) do update set
          impression = dataset_stats_daily.impression + excluded.impression,
          view_5s = dataset_stats_daily.view_5s + excluded.view_5s,
          dwell_seconds = dataset_stats_daily.dwell_seconds + excluded.dwell_seconds,
          explore = dataset_stats_daily.explore + excluded.explore,
          edit = dataset_stats_daily.edit + excluded.edit,
          polish = dataset_stats_daily.polish + excluded.polish,
          studio = dataset_stats_daily.studio + excluded.studio,
          share_link = dataset_stats_daily.share_link + excluded.share_link,
          share_image = dataset_stats_daily.share_image + excluded.share_image,
          save_image = dataset_stats_daily.save_image + excluded.save_image,
          video = dataset_stats_daily.video + excluded.video,
          remix = dataset_stats_daily.remix + excluded.remix,
          link_open = dataset_stats_daily.link_open + excluded.link_open,
          game_played = dataset_stats_daily.game_played + excluded.game_played;
      end if;
    end loop;
  end if;
end;
$$;


-- ============================================================================
-- Phase 11: Takes, Hope/Worry Reactions & Card Improvement Queue
-- (Idempotent schema; DO NOT run on production Supabase without Gaspard's OK)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.takes (
  id text PRIMARY KEY,
  card_key text NOT NULL,
  text text NOT NULL CHECK (char_length(text) BETWEEN 8 AND 280),
  author_name text NOT NULL,
  author_handle text,
  stance text NOT NULL DEFAULT 'neutral',
  data_checked boolean NOT NULL DEFAULT false,
  likes integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'held', 'rejected')),
  hold_reason text,
  featured_in_carousel boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_takes_card_status ON public.takes (card_key, status, likes DESC);

CREATE TABLE IF NOT EXISTS public.card_reactions (
  card_key text PRIMARY KEY,
  hope_count integer NOT NULL DEFAULT 0,
  worry_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.card_improvements (
  id text PRIMARY KEY,
  card_key text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('hook', 'data_correction', 'pairing', 'title_callout')),
  suggestion text NOT NULL,
  source_url text,
  contributor_name text NOT NULL DEFAULT 'Reader',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  ai_precheck_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- P0 Anti-Gaming: Persistent Likes, Votes, Distinct-IP Reports & Shared Limits
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.take_likes (
  take_id text NOT NULL REFERENCES public.takes(id) ON DELETE CASCADE,
  actor_key text NOT NULL,
  ip_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (take_id, actor_key)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_take_likes_take_ip
  ON public.take_likes (take_id, ip_hash);

ALTER TABLE public.take_likes ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.card_votes (
  card_key text NOT NULL,
  actor_key text NOT NULL,
  ip_hash text NOT NULL,
  reaction text NOT NULL CHECK (reaction IN ('hope', 'worry')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (card_key, actor_key)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_card_votes_card_ip
  ON public.card_votes (card_key, ip_hash);

ALTER TABLE public.card_votes ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.take_reports (
  take_id text NOT NULL REFERENCES public.takes(id) ON DELETE CASCADE,
  ip_hash text NOT NULL,
  actor_key text NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (take_id, ip_hash)
);

ALTER TABLE public.take_reports ENABLE ROW LEVEL SECURITY;

-- Shared atomic rate limiter across all Vercel serverless instances
CREATE OR REPLACE FUNCTION public.consume_action_rate_limit(
  p_bucket_key text,
  p_max integer,
  p_window_seconds integer DEFAULT 3600
)
RETURNS TABLE (
  allowed boolean,
  remaining integer,
  retry_after_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_window interval := make_interval(secs => greatest(1, coalesce(p_window_seconds, 3600)));
  v_count integer := 0;
  v_reset timestamptz := v_now + v_window;
BEGIN
  INSERT INTO public.api_rate_limits (bucket_key, count, reset_at)
  VALUES (p_bucket_key, 0, v_reset)
  ON CONFLICT (bucket_key) DO NOTHING;

  SELECT r.count, r.reset_at
  INTO v_count, v_reset
  FROM public.api_rate_limits r
  WHERE r.bucket_key = p_bucket_key
  FOR UPDATE;

  IF v_reset <= v_now THEN
    v_count := 0;
    v_reset := v_now + v_window;
  END IF;

  IF v_count >= p_max THEN
    RETURN QUERY SELECT
      false,
      0,
      greatest(1, ceil(extract(epoch FROM (v_reset - v_now)))::integer);
    RETURN;
  END IF;

  UPDATE public.api_rate_limits
    SET count = v_count + 1, reset_at = v_reset
    WHERE bucket_key = p_bucket_key;

  RETURN QUERY SELECT
    true,
    greatest(0, p_max - (v_count + 1)),
    0;
END;
$$;

-- Atomic one-like-per-person-per-take (deduped by actor_key AND ip_hash)
CREATE OR REPLACE FUNCTION public.record_take_like(
  p_take_id text,
  p_actor_key text,
  p_ip_hash text
)
RETURNS TABLE (
  found boolean,
  likes integer,
  deduplicated boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_likes integer;
BEGIN
  SELECT t.likes INTO v_likes
  FROM public.takes t
  WHERE t.id = p_take_id AND t.status = 'published'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0, false;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.take_likes l
    WHERE l.take_id = p_take_id
      AND (l.actor_key = p_actor_key OR l.ip_hash = p_ip_hash)
  ) THEN
    RETURN QUERY SELECT true, v_likes, true;
    RETURN;
  END IF;

  INSERT INTO public.take_likes (take_id, actor_key, ip_hash)
  VALUES (p_take_id, p_actor_key, p_ip_hash)
  ON CONFLICT DO NOTHING;

  IF NOT FOUND THEN
    RETURN QUERY SELECT true, v_likes, true;
    RETURN;
  END IF;

  UPDATE public.takes
    SET likes = v_likes + 1
    WHERE id = p_take_id;

  RETURN QUERY SELECT true, v_likes + 1, false;
END;
$$;

-- Atomic one-vote-per-person-per-card (deduped by actor_key AND ip_hash)
CREATE OR REPLACE FUNCTION public.record_card_vote(
  p_card_key text,
  p_reaction text,
  p_actor_key text,
  p_ip_hash text
)
RETURNS TABLE (
  hope_count integer,
  worry_count integer,
  deduplicated boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hope integer := 0;
  v_worry integer := 0;
BEGIN
  INSERT INTO public.card_reactions (card_key, hope_count, worry_count, updated_at)
  VALUES (p_card_key, 0, 0, now())
  ON CONFLICT (card_key) DO NOTHING;

  SELECT r.hope_count, r.worry_count
  INTO v_hope, v_worry
  FROM public.card_reactions r
  WHERE r.card_key = p_card_key
  FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.card_votes v
    WHERE v.card_key = p_card_key
      AND (v.actor_key = p_actor_key OR v.ip_hash = p_ip_hash)
  ) THEN
    RETURN QUERY SELECT v_hope, v_worry, true;
    RETURN;
  END IF;

  INSERT INTO public.card_votes (card_key, actor_key, ip_hash, reaction)
  VALUES (p_card_key, p_actor_key, p_ip_hash, p_reaction)
  ON CONFLICT DO NOTHING;

  IF NOT FOUND THEN
    RETURN QUERY SELECT v_hope, v_worry, true;
    RETURN;
  END IF;

  IF p_reaction = 'worry' THEN
    v_worry := v_worry + 1;
  ELSE
    v_hope := v_hope + 1;
  END IF;

  UPDATE public.card_reactions
    SET hope_count = v_hope,
        worry_count = v_worry,
        updated_at = now()
    WHERE card_key = p_card_key;

  RETURN QUERY SELECT v_hope, v_worry, false;
END;
$$;

-- Atomic distinct-IP report tracking (holds take only at >= p_threshold distinct IPs)
CREATE OR REPLACE FUNCTION public.record_take_report(
  p_take_id text,
  p_ip_hash text,
  p_actor_key text,
  p_reason text DEFAULT 'Reported by community member',
  p_threshold integer DEFAULT 3
)
RETURNS TABLE (
  found boolean,
  held boolean,
  report_count integer,
  already_reported boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted integer := 0;
  v_count integer := 0;
  v_should_hold boolean := false;
  v_note text;
BEGIN
  PERFORM 1 FROM public.takes t WHERE t.id = p_take_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, false, 0, false;
    RETURN;
  END IF;

  INSERT INTO public.take_reports (take_id, ip_hash, actor_key, reason)
  VALUES (p_take_id, p_ip_hash, p_actor_key, coalesce(nullif(trim(p_reason), ''), 'Reported by community member'))
  ON CONFLICT (take_id, ip_hash) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  SELECT count(DISTINCT tr.ip_hash)::integer
  INTO v_count
  FROM public.take_reports tr
  WHERE tr.take_id = p_take_id;

  v_should_hold := v_count >= greatest(1, coalesce(p_threshold, 3));

  IF v_inserted > 0 THEN
    v_note := CASE
      WHEN v_should_hold THEN 'Held after ' || v_count || ' reports: ' || coalesce(nullif(trim(p_reason), ''), 'Reported by community member')
      ELSE 'Reported (' || v_count || '/' || greatest(1, coalesce(p_threshold, 3)) || ') — queued for admin review: ' || coalesce(nullif(trim(p_reason), ''), 'Reported by community member')
    END;

    UPDATE public.takes
      SET hold_reason = v_note,
          status = CASE WHEN v_should_hold THEN 'held' ELSE status END
      WHERE id = p_take_id;
  END IF;

  RETURN QUERY SELECT true, v_should_hold, v_count, (v_inserted = 0);
END;
$$;
