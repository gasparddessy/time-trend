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
