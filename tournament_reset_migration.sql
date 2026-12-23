-- NICA tournament-scoped statistics and reset support.
-- Run this migration in Supabase SQL Editor before enabling the reset API.

create table if not exists public.tournaments (
  id text primary key,
  name text not null,
  season text not null default '',
  format text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tournaments enable row level security;

alter table public.matches
  add column if not exists tournament_id text;

create table if not exists public.tournament_team_stats (
  tournament_id text not null references public.tournaments(id) on delete cascade,
  team_id text not null,
  matches integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  ties integer not null default 0,
  no_results integer not null default 0,
  points numeric(10,2) not null default 0,
  net_run_rate numeric(10,4) not null default 0,
  runs_scored numeric(14,2) not null default 0,
  overs_faced numeric(14,2) not null default 0,
  runs_conceded numeric(14,2) not null default 0,
  overs_bowled numeric(14,2) not null default 0,
  position integer,
  updated_at timestamptz not null default now(),
  primary key (tournament_id, team_id)
);

create table if not exists public.tournament_player_stats (
  tournament_id text not null references public.tournaments(id) on delete cascade,
  player_id text not null references public.players(id) on delete cascade,
  format text not null check (format in ('Test', 'ODI', 'T20I')),
  stats jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (tournament_id, player_id, format)
);

create table if not exists public.tournament_rankings (
  tournament_id text not null references public.tournaments(id) on delete cascade,
  category text not null check (category in ('batting', 'bowling', 'all-rounder')),
  player_id text not null references public.players(id) on delete cascade,
  position integer not null check (position > 0),
  rating_points numeric(12,2) not null default 0,
  stats jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (tournament_id, category, player_id),
  unique (tournament_id, category, position)
);

create table if not exists public.tournament_reset_audit (
  id bigint generated always as identity primary key,
  tournament_id text not null references public.tournaments(id) on delete cascade,
  admin_id text not null,
  operation text not null default 'reset',
  status text not null check (status in ('started', 'succeeded', 'failed')),
  categories text[] not null default '{}'::text[],
  snapshot jsonb not null default '{}'::jsonb,
  error text,
  created_at timestamptz not null default now()
);

create index if not exists matches_tournament_id_idx
  on public.matches(tournament_id);
create index if not exists tournament_player_stats_lookup_idx
  on public.tournament_player_stats(tournament_id, format);
create index if not exists tournament_reset_audit_lookup_idx
  on public.tournament_reset_audit(tournament_id, created_at desc);

alter table public.tournament_team_stats enable row level security;
alter table public.tournament_player_stats enable row level security;
alter table public.tournament_rankings enable row level security;
alter table public.tournament_reset_audit enable row level security;

create or replace function public.reset_tournament(
  p_tournament_id text,
  p_admin_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_snapshot jsonb;
  v_audit_id bigint;
begin
  if p_tournament_id is null or btrim(p_tournament_id) = '' then
    return jsonb_build_object('ok', false, 'error', 'Tournament ID is required');
  end if;

  if not exists (select 1 from public.tournaments where id = p_tournament_id) then
    return jsonb_build_object('ok', false, 'error', 'Tournament not found');
  end if;

  select jsonb_build_object(
    'team_stats', coalesce((
      select jsonb_agg(to_jsonb(t)) from public.tournament_team_stats t
      where t.tournament_id = p_tournament_id
    ), '[]'::jsonb),
    'player_stats', coalesce((
      select jsonb_agg(to_jsonb(p)) from public.tournament_player_stats p
      where p.tournament_id = p_tournament_id
    ), '[]'::jsonb)
  ) into v_snapshot;

  insert into public.tournament_reset_audit(
    tournament_id, admin_id, operation, status, categories, snapshot
  ) values (
    p_tournament_id,
    coalesce(nullif(btrim(p_admin_id), ''), 'admin-session'),
    'reset',
    'started',
    array['points-table', 'tournament-player-stats', 'tournament-rankings'],
    v_snapshot
  ) returning id into v_audit_id;

  delete from public.tournament_player_stats
  where tournament_id = p_tournament_id;

  delete from public.tournament_rankings
  where tournament_id = p_tournament_id;

  delete from public.tournament_team_stats
  where tournament_id = p_tournament_id;

  insert into public.tournament_team_stats(tournament_id, team_id)
  select distinct p_tournament_id, team_id
  from (
    select match_json->>'team_a' as team_id
    from public.matches
    where tournament_id = p_tournament_id
      and match_json->>'team_a' is not null
    union
    select match_json->>'team_b' as team_id
    from public.matches
    where tournament_id = p_tournament_id
      and match_json->>'team_b' is not null
  ) teams
  where btrim(team_id) <> '';

  update public.tournament_reset_audit
  set status = 'succeeded'
  where id = v_audit_id;

  return jsonb_build_object(
    'ok', true,
    'tournament_id', p_tournament_id,
    'audit_id', v_audit_id
  );
exception when others then
  insert into public.tournament_reset_audit(
    tournament_id, admin_id, operation, status, categories, snapshot, error
  ) values (
    p_tournament_id,
    coalesce(nullif(btrim(p_admin_id), ''), 'admin-session'),
    'reset',
    'failed',
    array['points-table', 'tournament-player-stats', 'tournament-rankings'],
    coalesce(v_snapshot, '{}'::jsonb),
    sqlerrm
  );
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$$;

revoke all on function public.reset_tournament(text, text) from public;
revoke all on function public.reset_tournament(text, text) from anon;
revoke all on function public.reset_tournament(text, text) from authenticated;
grant execute on function public.reset_tournament(text, text) to service_role;

drop function if exists public.replace_tournament_stats(text, jsonb, jsonb);

create or replace function public.replace_tournament_stats(
  p_tournament_id text,
  p_team_stats jsonb,
  p_player_stats jsonb,
  p_rankings jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_tournament_id is null or btrim(p_tournament_id) = '' then
    return jsonb_build_object('ok', false, 'error', 'Tournament ID is required');
  end if;

  delete from public.tournament_player_stats
  where tournament_id = p_tournament_id;

  delete from public.tournament_team_stats
  where tournament_id = p_tournament_id;

  delete from public.tournament_rankings
  where tournament_id = p_tournament_id;

  insert into public.tournament_team_stats(
    tournament_id, team_id, matches, wins, losses, ties, no_results,
    points, net_run_rate, runs_scored, overs_faced, runs_conceded, overs_bowled
  )
  select
    p_tournament_id,
    team_id,
    matches,
    wins,
    losses,
    ties,
    no_results,
    points,
    net_run_rate,
    runs_scored,
    overs_faced,
    runs_conceded,
    overs_bowled
  from jsonb_to_recordset(coalesce(p_team_stats, '[]'::jsonb)) as row(
    team_id text,
    matches integer,
    wins integer,
    losses integer,
    ties integer,
    no_results integer,
    points numeric,
    net_run_rate numeric,
    runs_scored numeric,
    overs_faced numeric,
    runs_conceded numeric,
    overs_bowled numeric
  );

  insert into public.tournament_player_stats(
    tournament_id, player_id, format, stats
  )
  select
    p_tournament_id,
    player_id,
    format,
    stats
  from jsonb_to_recordset(coalesce(p_player_stats, '[]'::jsonb)) as row(
    player_id text,
    format text,
    stats jsonb
  );

  insert into public.tournament_rankings(
    tournament_id, category, player_id, position, rating_points, stats
  )
  select
    p_tournament_id,
    category,
    player_id,
    position,
    rating_points,
    stats
  from jsonb_to_recordset(coalesce(p_rankings, '[]'::jsonb)) as row(
    category text,
    player_id text,
    position integer,
    rating_points numeric,
    stats jsonb
  );

  return jsonb_build_object(
    'ok', true,
    'tournament_id', p_tournament_id,
    'teams', jsonb_array_length(coalesce(p_team_stats, '[]'::jsonb)),
    'players', jsonb_array_length(coalesce(p_player_stats, '[]'::jsonb)),
    'rankings', jsonb_array_length(coalesce(p_rankings, '[]'::jsonb))
  );
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$$;

revoke all on function public.replace_tournament_stats(text, jsonb, jsonb, jsonb) from public;
revoke all on function public.replace_tournament_stats(text, jsonb, jsonb, jsonb) from anon;
revoke all on function public.replace_tournament_stats(text, jsonb, jsonb, jsonb) from authenticated;
grant execute on function public.replace_tournament_stats(text, jsonb, jsonb, jsonb) to service_role;

-- Existing match JSON is preserved. This backfill only creates deterministic
-- tournament IDs for rows that already carry a tournament_id or series name.
insert into public.tournaments(id, name, season, format)
select distinct
  lower(regexp_replace(
    coalesce(
      match_json->>'tournament_id',
      match_json->>'tournament',
      match_json->>'series',
      match_json->>'competition'
    ),
    '[^a-z0-9]+',
    '-',
    'gi'
  )),
  coalesce(
    match_json->>'tournament',
    match_json->>'series',
    match_json->>'competition',
    'Tournament'
  ),
  coalesce(match_json->>'season', ''),
  coalesce(match_json->>'format', '')
from public.matches
where coalesce(
  match_json->>'tournament_id',
  match_json->>'tournament',
  match_json->>'series',
  match_json->>'competition'
) is not null
on conflict (id) do nothing;

update public.matches
set tournament_id = lower(regexp_replace(
  coalesce(
    match_json->>'tournament_id',
    match_json->>'tournament',
    match_json->>'series',
    match_json->>'competition'
  ),
  '[^a-z0-9]+',
  '-',
  'gi'
))
where tournament_id is null
  and coalesce(
    match_json->>'tournament_id',
    match_json->>'tournament',
    match_json->>'series',
    match_json->>'competition'
  ) is not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'matches_tournament_id_fkey'
      and conrelid = 'public.matches'::regclass
  ) then
    alter table public.matches
      add constraint matches_tournament_id_fkey
      foreign key (tournament_id)
      references public.tournaments(id)
      on delete restrict;
  end if;
end;
$$;
