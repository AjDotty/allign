-- Allign tagger: venues, tagger columns on matches, and the events table.
--
-- Based on the tagger brief's schema.sql, adapted to the live database:
--   * `matches` already exists (organisation_id, opponent, date, ...), so instead of
--     creating it we add the tagger columns from schema.sql as nullable columns.
--   * `events` is new and follows schema.sql exactly, plus created_at/updated_at.
--     Access is scoped through events.match_id -> matches.organisation_id.
--   * `venues` follows schema.sql plus `confirmed` (false = placeholder size).

-- ─── venues ──────────────────────────────────────────────────────────────────

create table if not exists venues (
  id          text primary key,          -- e.g. 'bobby-moore-9v9'
  name        text not null,
  length_m    numeric not null,          -- goal to goal
  width_m     numeric not null,          -- touchline to touchline
  format      text,                      -- '9v9', '11v11' ...
  confirmed   boolean not null default false  -- false = placeholder size, not yet measured
);

alter table venues enable row level security;

drop policy if exists "signed-in users can read venues" on venues;
create policy "signed-in users can read venues"
  on venues for select
  to authenticated
  using (true);

-- Seed from venues.json (sizes are placeholders until measured).
insert into venues (id, name, length_m, width_m, format, confirmed) values
  ('half-pitch',      'Half pitch (played across a full-size pitch)', 68, 52.5, '9v9', false),
  ('bobby-moore-9v9', 'Bobby Moore 9v9',                              73, 46,   '9v9', false)
on conflict (id) do nothing;

-- ─── matches: tagger columns ─────────────────────────────────────────────────

alter table matches
  add column if not exists venue_id          text references venues(id),
  add column if not exists home_team         text,
  add column if not exists away_team         text,
  add column if not exists video_file        text,           -- file name only; video stays local
  add column if not exists source            text default 'allign',  -- 'livetag' for imports
  add column if not exists second_half_start numeric(8,2);   -- match time (s) where the 2nd half starts

-- ─── events ──────────────────────────────────────────────────────────────────

create table if not exists events (
  id           uuid primary key default gen_random_uuid(),
  match_id     uuid not null references matches(id) on delete cascade,
  t            numeric(8,2) not null,      -- video time in seconds
  clip_start   numeric(8,2),
  clip_end     numeric(8,2),
  action       text not null,              -- Pass, Shot, Tackle ...
  team         text,
  player       text,
  success      boolean,                    -- null = not marked
  grade        smallint check (grade between -1 and 2),
  labels       text[],                     -- any other labels
  comment      text,
  x            numeric(5,2) check (x between 0 and 100),      -- along the length (own goal -> opponent goal)
  y            numeric(5,2) check (y between 0 and 100),      -- across the width
  end_x        numeric(5,2) check (end_x between 0 and 100),
  end_y        numeric(5,2) check (end_y between 0 and 100),
  error_linked boolean default false,      -- true if a separate LiveTag "Error" tag marked this as failed
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists events_match_idx   on events(match_id);
create index if not exists events_player_idx  on events(player);
create index if not exists events_match_t_idx on events(match_id, t);

create or replace function events_touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists events_touch_updated_at on events;
create trigger events_touch_updated_at
  before update on events
  for each row execute function events_touch_updated_at();

-- RLS: members of the organisation that owns the match can read and write its events.
alter table events enable row level security;

drop policy if exists "org members can read events"   on events;
drop policy if exists "org members can insert events" on events;
drop policy if exists "org members can update events" on events;
drop policy if exists "org members can delete events" on events;

create policy "org members can read events"
  on events for select
  using (
    exists (
      select 1
      from matches mt
      join organisation_members om on om.organisation_id = mt.organisation_id
      join members m on m.id = om.member_id
      where mt.id = events.match_id
        and m.user_id = auth.uid()
    )
  );

create policy "org members can insert events"
  on events for insert
  with check (
    exists (
      select 1
      from matches mt
      join organisation_members om on om.organisation_id = mt.organisation_id
      join members m on m.id = om.member_id
      where mt.id = events.match_id
        and m.user_id = auth.uid()
    )
  );

create policy "org members can update events"
  on events for update
  using (
    exists (
      select 1
      from matches mt
      join organisation_members om on om.organisation_id = mt.organisation_id
      join members m on m.id = om.member_id
      where mt.id = events.match_id
        and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from matches mt
      join organisation_members om on om.organisation_id = mt.organisation_id
      join members m on m.id = om.member_id
      where mt.id = events.match_id
        and m.user_id = auth.uid()
    )
  );

create policy "org members can delete events"
  on events for delete
  using (
    exists (
      select 1
      from matches mt
      join organisation_members om on om.organisation_id = mt.organisation_id
      join members m on m.id = om.member_id
      where mt.id = events.match_id
        and m.user_id = auth.uid()
    )
  );

-- ─── LiveTag import: replace a match's events in one transaction ─────────────
-- security invoker, so the events RLS policies above still apply to the caller.

create or replace function import_match_events(
  p_match_id uuid,
  p_events   jsonb,
  p_venue_id text default null,
  p_replace  boolean default false
) returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  existing integer;
  inserted integer;
begin
  select count(*) into existing from events where match_id = p_match_id;
  if existing > 0 and not p_replace then
    raise exception 'Match already has % events; confirm replacing them first', existing
      using errcode = 'P0001';
  end if;

  delete from events where match_id = p_match_id;

  insert into events (match_id, t, clip_start, clip_end, action, team, player, success, grade,
                      labels, comment, x, y, end_x, end_y, error_linked)
  select p_match_id, e.t, e.clip_start, e.clip_end, e.action, e.team, e.player, e.success, e.grade,
         coalesce(e.labels, '{}'), e.comment, e.x, e.y, e.end_x, e.end_y, coalesce(e.error_linked, false)
  from jsonb_to_recordset(p_events) as e(
    t numeric, clip_start numeric, clip_end numeric, action text, team text, player text,
    success boolean, grade smallint, labels text[], comment text,
    x numeric, y numeric, end_x numeric, end_y numeric, error_linked boolean
  );
  get diagnostics inserted = row_count;

  update matches
     set source = 'livetag',
         venue_id = coalesce(p_venue_id, venue_id)
   where id = p_match_id;

  return inserted;
end $$;

revoke execute on function import_match_events(uuid, jsonb, text, boolean) from public, anon;
grant execute on function import_match_events(uuid, jsonb, text, boolean) to authenticated;
