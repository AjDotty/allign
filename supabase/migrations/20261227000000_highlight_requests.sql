-- Highlight reel requests: a player picks what they want in the reel for a match, staff are
-- notified, and the finished reel's link is stored back on the request.

create table if not exists highlight_requests (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references organisations(id) on delete cascade,
  match_id         uuid not null references matches(id) on delete cascade,
  player_id        uuid not null references players(id) on delete cascade,
  requested_by     uuid references members(id) on delete set null,
  formats          text[] not null check (cardinality(formats) > 0 and formats <@ array['16:9', '9:16']),
  actions          text[] not null check (actions <@ array['shot', 'pass', 'dribble', 'carry', 'defensive_action']),
  quality          text not null check (quality in ('best', 'solid', 'all')),
  key_moments      boolean not null default true,
  note             text check (char_length(note) <= 300),
  status           text not null default 'requested' check (status in ('requested', 'ready')),
  reel_url         text,
  created_at       timestamptz not null default now()
);
create index if not exists highlight_requests_player_idx on highlight_requests(player_id, match_id, created_at desc);

alter table highlight_requests enable row level security;
drop policy if exists "Members view highlight requests" on highlight_requests;
create policy "Members view highlight requests" on highlight_requests for select
  using (organisation_id = any (get_my_organisation_ids()));
-- No insert / update policy: requests are created by the function below.

create or replace function request_highlight_reel(
  p_match_id uuid, p_player_id uuid, p_formats text[], p_actions text[],
  p_quality text, p_key_moments boolean, p_note text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_org     uuid;
  v_player  text;
  v_match   matches%rowtype;
  v_id      uuid;
begin
  select * into v_match from matches where id = p_match_id and organisation_id = any (get_my_organisation_ids());
  if not found then raise exception 'Match not found' using errcode = '42501'; end if;
  v_org := v_match.organisation_id;

  select name into v_player from players where id = p_player_id and home_organisation_id = v_org;
  if not found then raise exception 'Player not found' using errcode = '42501'; end if;
  if not exists (select 1 from match_events where match_id = p_match_id and player_id = p_player_id) then
    raise exception 'There are no actions for this player in that match';
  end if;
  -- Stops repeat clicks from flooding staff with notifications.
  if (select count(*) from highlight_requests
      where match_id = p_match_id and player_id = p_player_id and status = 'requested') >= 3 then
    raise exception 'You already have 3 reels waiting for this match';
  end if;

  insert into highlight_requests (organisation_id, match_id, player_id, requested_by, formats, actions, quality, key_moments, note)
  values (v_org, p_match_id, p_player_id, (select id from members where user_id = auth.uid() limit 1),
          p_formats, p_actions, p_quality, coalesce(p_key_moments, true), nullif(trim(p_note), ''))
  returning id into v_id;

  insert into notifications (organisation_id, user_id, kind, match_id, title, body)
  select v_org, m.user_id, 'highlight_requested', p_match_id,
         v_player || ' wants a highlight reel: '
           || coalesce(nullif(concat_ws(' v ', v_match.home_team, v_match.away_team), ''), 'vs ' || coalesce(v_match.opponent, 'Unknown')),
         concat_ws(' · ',
           array_to_string(p_formats, ' + '),
           case p_quality when 'best' then 'Best moments only' when 'solid' then 'Best + solid moments' else 'Everything' end,
           nullif(replace(array_to_string(p_actions, ', '), 'defensive_action', 'defending'), ''),
           case when coalesce(p_key_moments, true) then 'always include goals and big chances' end,
           nullif(trim(p_note), ''))
  from organisation_members om
  join members m on m.id = om.member_id
  where om.organisation_id = v_org
    and om.role in ('owner', 'admin', 'head_coach', 'analyst')
    and m.user_id is not null;

  return v_id;
end $$;

revoke execute on function request_highlight_reel(uuid, uuid, text[], text[], text, boolean, text) from public, anon;
grant execute on function request_highlight_reel(uuid, uuid, text[], text[], text, boolean, text) to authenticated;
