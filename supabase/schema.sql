-- LogScale shared public trend library schema for Supabase Postgres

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
  points jsonb not null,
  sources jsonb,
  created_at timestamptz not null default now()
);

create index if not exists trends_created_at_idx on public.trends (is_custom asc, created_at asc);

alter table public.trends enable row level security;

drop policy if exists "Public read trends" on public.trends;
create policy "Public read trends"
  on public.trends
  for select
  using (true);
