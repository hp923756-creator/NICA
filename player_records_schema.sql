-- Player records, manual per-format overrides, and format/category rankings.
-- Run after supabase_schema.sql in the Supabase SQL editor.

create table if not exists public.players (
  id text primary key,
  name text not null,
  image text not null default '',
  team text not null,
  role text not null check (role in ('Batsman', 'Bowler', 'All-rounder', 'Wicketkeeper')),
  country text not null default 'India',
  is_deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.player_format_records (
  player_id text not null references public.players(id) on delete cascade,
  format text not null check (format in ('Test', 'ODI', 'T20I')),
  stats jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (player_id, format)
);

create table if not exists public.player_rankings (
  id bigint generated always as identity primary key,
  format text not null check (format in ('Test', 'ODI', 'T20I')),
  category text not null check (category in ('batting', 'bowling', 'all-rounder')),
  player_id text not null references public.players(id) on delete cascade,
  position integer not null check (position > 0),
  rating_points numeric(12,2) not null default 0 check (rating_points >= 0),
  matches numeric(12,2) not null default 0,
  runs numeric(12,2) not null default 0,
  average numeric(12,2) not null default 0,
  strike_rate numeric(12,2) not null default 0,
  wickets numeric(12,2) not null default 0,
  bowling_average numeric(12,2) not null default 0,
  economy_rate numeric(12,2) not null default 0,
  batting_average numeric(12,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (format, category, player_id),
  unique (format, category, position)
);

create index if not exists player_format_records_player_idx
  on public.player_format_records(player_id);
create unique index if not exists players_name_unique
  on public.players(lower(name))
  where is_deleted = false;
create index if not exists player_rankings_list_idx
  on public.player_rankings(format, category, position);

create or replace function public.touch_player_manager_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists players_updated_at on public.players;
create trigger players_updated_at before update on public.players
for each row execute function public.touch_player_manager_updated_at();

drop trigger if exists player_format_records_updated_at on public.player_format_records;
create trigger player_format_records_updated_at before update on public.player_format_records
for each row execute function public.touch_player_manager_updated_at();

drop trigger if exists player_rankings_updated_at on public.player_rankings;
create trigger player_rankings_updated_at before update on public.player_rankings
for each row execute function public.touch_player_manager_updated_at();

alter table public.players enable row level security;
alter table public.player_format_records enable row level security;
alter table public.player_rankings enable row level security;

-- Reads and writes go through the Vercel API using the server-only service role.
-- No anon/authenticated write policies are created.
