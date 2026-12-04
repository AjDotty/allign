-- Workspaces, the tagger role, tag review hand-over and invites.
--
-- 1. Workspaces: a login can belong to several organisations (e.g. Ambition and Bala FC) and
--    works in one at a time. get_my_organisation_ids() — used by almost every RLS policy —
--    now returns only the ACTIVE workspace, so every page and policy follows the switcher, and
--    the app's `organisation_members … .eq('member_id', …).single()` lookups keep returning one row.
-- 2. Tagger role: sees Matches, Players and Tagger; can tag and mark success / fail, but can't
--    grade, send to VEI, edit lineups / players / templates or write reports. Enforced here.
-- 3. Review hand-over: the tagger submits a match; owners / admins / analysts get a notification.
-- 4. Invites: an owner creates an invite link; the invitee signs up (or in) and joins.

-- ─── 1. Workspaces ───────────────────────────────────────────────────────────

alter table members add column if not exists active_organisation_id uuid references organisations(id) on delete set null;

-- Exactly one organisation: the active one if it's still a membership, else the oldest membership.
create or replace function get_my_organisation_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select array(
    select om.organisation_id
    from organisation_members om
    join members m on m.id = om.member_id
    where m.user_id = auth.uid()
    order by (om.organisation_id = m.active_organisation_id) desc nulls last, om.created_at, om.organisation_id
    limit 1
  )
$$;

create or replace function my_role() returns text
language sql stable security definer set search_path = public as $$
  select om.role
  from organisation_members om
  join members m on m.id = om.member_id
  where m.user_id = auth.uid() and om.organisation_id = (get_my_organisation_ids())[1]
  limit 1
$$;

create or replace function is_tagger() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(my_role() = 'tagger', false)
$$;

-- All my workspaces (the organisation_members policy only shows the active one).
create or replace function my_workspaces()
returns table (id uuid, name text, type text, role text, active boolean)
language sql stable security definer set search_path = public as $$
  select o.id, o.name, o.type, om.role, o.id = (get_my_organisation_ids())[1]
  from organisation_members om
  join members m on m.id = om.member_id
  join organisations o on o.id = om.organisation_id
  where m.user_id = auth.uid()
  order by o.name
$$;

create or replace function switch_workspace(p_organisation_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from organisation_members om join members m on m.id = om.member_id
    where m.user_id = auth.uid() and om.organisation_id = p_organisation_id
  ) then
    raise exception 'You are not a member of that workspace' using errcode = '42501';
  end if;
  update members set active_organisation_id = p_organisation_id where user_id = auth.uid();
end $$;

-- ─── 2. Roles, workspace type, Bala FC ───────────────────────────────────────

alter table organisation_members drop constraint if exists organisation_members_role_check;
alter table organisation_members add constraint organisation_members_role_check
  check (role = any (array['owner', 'head_coach', 'coach', 'analyst', 'admin', 'tagger']));

-- 'league': analysing other teams' fixtures (matches are home team v away team).
alter table organisations drop constraint if exists organisations_type_check;
alter table organisations add constraint organisations_type_check
  check (type = any (array['commercial_academy', 'internal', 'event', 'league']));

insert into organisations (name, slug, type, location, active)
select 'Bala FC', 'bala-fc', 'league', 'London', true
where not exists (select 1 from organisations where slug = 'bala-fc');

-- The owner(s) of Allign Sessions own Bala FC too.
insert into organisation_members (member_id, organisation_id, role)
select om.member_id, b.id, 'owner'
from organisation_members om
join organisations a on a.id = om.organisation_id and a.slug = 'allign-sessions'
cross join (select id from organisations where slug = 'bala-fc') b
where om.role = 'owner'
  and not exists (select 1 from organisation_members x where x.member_id = om.member_id and x.organisation_id = b.id);

-- ─── 3. What a tagger can't do ───────────────────────────────────────────────

-- Grades are the reviewer's job.
create or replace function events_tagger_guard() returns trigger
language plpgsql as $$
begin
  if is_tagger() then
    if tg_op = 'INSERT' and new.grade is not null then
      raise exception 'Taggers can''t grade events' using errcode = '42501';
    elsif tg_op = 'UPDATE' and new.grade is distinct from old.grade then
      raise exception 'Taggers can''t grade events' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists events_tagger_guard on events;
create trigger events_tagger_guard before insert or update on events
  for each row execute function events_tagger_guard();

-- Tables members could write through one ALL policy: split into read (everyone) + write (not taggers).
-- match_events
drop policy if exists "Members manage match events" on match_events;
drop policy if exists "Members view match events" on match_events;
drop policy if exists "Staff write match events" on match_events;
create policy "Members view match events" on match_events for select
  using (organisation_id = any (get_my_organisation_ids()));
create policy "Staff write match events" on match_events for all
  using (organisation_id = any (get_my_organisation_ids()) and not is_tagger())
  with check (organisation_id = any (get_my_organisation_ids()) and not is_tagger());

-- match_events_staging
drop policy if exists "Members manage staging" on match_events_staging;
drop policy if exists "Staff manage staging" on match_events_staging;
create policy "Staff manage staging" on match_events_staging for all
  using (organisation_id = any (get_my_organisation_ids()) and not is_tagger())
  with check (organisation_id = any (get_my_organisation_ids()) and not is_tagger());

-- match_lineups
drop policy if exists "Members manage lineups" on match_lineups;
drop policy if exists "Members view lineups" on match_lineups;
drop policy if exists "Staff write lineups" on match_lineups;
create policy "Members view lineups" on match_lineups for select
  using (match_id in (select id from matches where organisation_id = any (get_my_organisation_ids())));
create policy "Staff write lineups" on match_lineups for all
  using (match_id in (select id from matches where organisation_id = any (get_my_organisation_ids())) and not is_tagger())
  with check (match_id in (select id from matches where organisation_id = any (get_my_organisation_ids())) and not is_tagger());

-- player_match_vei, player_profiles, vei_reports
drop policy if exists "Members view org VEI" on player_match_vei;
drop policy if exists "Members read org VEI" on player_match_vei;
drop policy if exists "Staff write org VEI" on player_match_vei;
create policy "Members read org VEI" on player_match_vei for select
  using (organisation_id = any (get_my_organisation_ids()));
create policy "Staff write org VEI" on player_match_vei for all
  using (organisation_id = any (get_my_organisation_ids()) and not is_tagger())
  with check (organisation_id = any (get_my_organisation_ids()) and not is_tagger());

drop policy if exists "Members view org player profiles" on player_profiles;
drop policy if exists "Members read org player profiles" on player_profiles;
drop policy if exists "Staff write org player profiles" on player_profiles;
create policy "Members read org player profiles" on player_profiles for select
  using (organisation_id = any (get_my_organisation_ids()));
create policy "Staff write org player profiles" on player_profiles for all
  using (organisation_id = any (get_my_organisation_ids()) and not is_tagger())
  with check (organisation_id = any (get_my_organisation_ids()) and not is_tagger());

drop policy if exists "Members manage reports" on vei_reports;
drop policy if exists "Members read VEI reports" on vei_reports;
drop policy if exists "Staff write VEI reports" on vei_reports;
create policy "Members read VEI reports" on vei_reports for select
  using (organisation_id = any (get_my_organisation_ids()));
create policy "Staff write VEI reports" on vei_reports for all
  using (organisation_id = any (get_my_organisation_ids()) and not is_tagger())
  with check (organisation_id = any (get_my_organisation_ids()) and not is_tagger());

-- player_parents (parent access is staff-only)
drop policy if exists "Members manage player parents" on player_parents;
drop policy if exists "Staff manage player parents" on player_parents;
create policy "Staff manage player parents" on player_parents for all
  using (player_id in (select id from players where home_organisation_id = any (get_my_organisation_ids())) and not is_tagger())
  with check (player_id in (select id from players where home_organisation_id = any (get_my_organisation_ids())) and not is_tagger());

-- players / matches / reports: taggers don't create them.
drop policy if exists "Players are insertable by org members" on players;
create policy "Players are insertable by org members" on players for insert to authenticated
  with check (home_organisation_id = any (get_my_organisation_ids()) and not is_tagger());

drop policy if exists "Members insert matches" on matches;
create policy "Members insert matches" on matches for insert
  with check (organisation_id = any (get_my_organisation_ids()) and not is_tagger());

drop policy if exists "org members can insert reports" on reports;
create policy "org members can insert reports" on reports for insert
  with check (organisation_id = any (get_my_organisation_ids()) and not is_tagger());

-- tagger_templates: the code window is set by staff.
drop policy if exists "org members can insert tagger templates" on tagger_templates;
drop policy if exists "org members can update tagger templates" on tagger_templates;
drop policy if exists "org members can delete tagger templates" on tagger_templates;
create policy "org members can insert tagger templates" on tagger_templates for insert
  with check (organisation_id = any (get_my_organisation_ids()) and not is_tagger());
create policy "org members can update tagger templates" on tagger_templates for update
  using (organisation_id = any (get_my_organisation_ids()) and not is_tagger())
  with check (organisation_id = any (get_my_organisation_ids()) and not is_tagger());
create policy "org members can delete tagger templates" on tagger_templates for delete
  using (organisation_id = any (get_my_organisation_ids()) and not is_tagger());

-- ─── 4. Review hand-over ─────────────────────────────────────────────────────

alter table matches
  add column if not exists tagging_status text check (tagging_status in ('submitted', 'reviewed')),  -- null = being tagged
  add column if not exists submitted_by   uuid references members(id) on delete set null,
  add column if not exists submitted_at   timestamptz,
  add column if not exists reviewed_at    timestamptz;

create table if not exists notifications (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references organisations(id) on delete cascade,
  user_id          uuid not null references auth.users(id) on delete cascade,
  kind             text not null,                 -- 'tags_submitted' …
  match_id         uuid references matches(id) on delete cascade,
  title            text not null,
  body             text,
  created_at       timestamptz not null default now(),
  read_at          timestamptz
);
create index if not exists notifications_user_idx on notifications(user_id, read_at, created_at desc);

alter table notifications enable row level security;
drop policy if exists "users read own notifications" on notifications;
drop policy if exists "users mark own notifications read" on notifications;
create policy "users read own notifications" on notifications for select using (user_id = auth.uid());
create policy "users mark own notifications read" on notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- No insert policy: notifications are created by the functions below.

-- Tagger (or anyone in the workspace) hands a match over for review. Returns how many were notified.
create or replace function submit_match_for_review(p_match_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_match   matches%rowtype;
  v_member  members%rowtype;
  v_tags    integer;
  v_label   text;
  v_count   integer;
begin
  select * into v_match from matches where id = p_match_id;
  if not found or not (v_match.organisation_id = any (get_my_organisation_ids())) then
    raise exception 'Match not found' using errcode = '42501';
  end if;
  select * into v_member from members where user_id = auth.uid();
  select count(*) into v_tags from events where match_id = p_match_id;
  if v_tags = 0 then
    raise exception 'There are no tags to submit yet';
  end if;

  update matches
     set tagging_status = 'submitted', submitted_by = v_member.id, submitted_at = now(), reviewed_at = null
   where id = p_match_id;

  v_label := coalesce(nullif(concat_ws(' v ', v_match.home_team, v_match.away_team), ''), 'vs ' || coalesce(v_match.opponent, 'Unknown'))
             || coalesce(' (' || to_char(v_match.date, 'DD Mon') || ')', '');

  insert into notifications (organisation_id, user_id, kind, match_id, title, body)
  select v_match.organisation_id, m.user_id, 'tags_submitted', p_match_id,
         coalesce(v_member.name, 'A tagger') || ' submitted ' || v_label || ' for review',
         v_tags || ' tag' || case when v_tags = 1 then '' else 's' end || ' ready for results and grades'
  from organisation_members om
  join members m on m.id = om.member_id
  where om.organisation_id = v_match.organisation_id
    and om.role in ('owner', 'admin', 'head_coach', 'analyst')
    and m.user_id is not null
    and m.user_id <> auth.uid();
  get diagnostics v_count = row_count;
  return v_count;
end $$;

create or replace function mark_match_reviewed(p_match_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if is_tagger() then
    raise exception 'Only staff can mark a match reviewed' using errcode = '42501';
  end if;
  update matches set tagging_status = 'reviewed', reviewed_at = now()
   where id = p_match_id and organisation_id = any (get_my_organisation_ids());
  if not found then
    raise exception 'Match not found' using errcode = '42501';
  end if;
  update notifications set read_at = now() where match_id = p_match_id and user_id = auth.uid() and read_at is null;
end $$;

-- ─── 5. Invites ──────────────────────────────────────────────────────────────

create table if not exists workspace_invites (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references organisations(id) on delete cascade,
  email            text not null,
  role             text not null check (role in ('tagger', 'analyst', 'coach', 'admin')),
  token            uuid not null unique default gen_random_uuid(),
  invited_by       uuid references members(id) on delete set null,
  created_at       timestamptz not null default now(),
  accepted_at      timestamptz,
  accepted_by      uuid references members(id) on delete set null
);

alter table workspace_invites enable row level security;
drop policy if exists "workspace admins manage invites" on workspace_invites;
create policy "workspace admins manage invites" on workspace_invites for all
  using (organisation_id = any (get_my_organisation_ids()) and my_role() in ('owner', 'admin'))
  with check (organisation_id = any (get_my_organisation_ids()) and my_role() in ('owner', 'admin'));

-- What the join page shows before sign-up (the token is the secret).
create or replace function invite_info(p_token uuid)
returns table (organisation_name text, email text, role text, accepted boolean)
language sql stable security definer set search_path = public as $$
  select o.name, i.email, i.role, i.accepted_at is not null
  from workspace_invites i join organisations o on o.id = i.organisation_id
  where i.token = p_token
$$;

-- Signed-in invitee joins the workspace (and it becomes their active one).
create or replace function accept_invite(p_token uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_invite  workspace_invites%rowtype;
  v_email   text;
  v_name    text;
  v_member  uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  select * into v_invite from workspace_invites where token = p_token;
  if not found then
    raise exception 'This invite link isn''t valid';
  end if;
  select email, coalesce(raw_user_meta_data ->> 'name', split_part(email, '@', 1))
    into v_email, v_name from auth.users where id = auth.uid();
  if lower(v_email) <> lower(v_invite.email) then
    raise exception 'This invite is for %. Sign in with that email address.', v_invite.email;
  end if;

  select id into v_member from members where user_id = auth.uid() limit 1;
  if v_member is null then
    insert into members (user_id, name, email) values (auth.uid(), v_name, v_email) returning id into v_member;
  end if;

  if v_invite.accepted_at is not null and v_invite.accepted_by is distinct from v_member then
    raise exception 'This invite has already been used';
  end if;

  insert into organisation_members (member_id, organisation_id, role)
  select v_member, v_invite.organisation_id, v_invite.role
  where not exists (select 1 from organisation_members where member_id = v_member and organisation_id = v_invite.organisation_id);

  update members set active_organisation_id = v_invite.organisation_id where id = v_member;
  update workspace_invites set accepted_at = coalesce(accepted_at, now()), accepted_by = v_member where id = v_invite.id;
  return v_invite.organisation_id;
end $$;

-- ─── Grants ──────────────────────────────────────────────────────────────────

revoke execute on function my_workspaces() from public, anon;
revoke execute on function switch_workspace(uuid) from public, anon;
-- my_role() / is_tagger() stay executable by everyone: RLS policies call them (they return null / false when signed out).
revoke execute on function submit_match_for_review(uuid) from public, anon;
revoke execute on function mark_match_reviewed(uuid) from public, anon;
revoke execute on function accept_invite(uuid) from public, anon;
grant execute on function my_workspaces(), switch_workspace(uuid), my_role(), is_tagger(),
  submit_match_for_review(uuid), mark_match_reviewed(uuid), accept_invite(uuid) to authenticated;
grant execute on function invite_info(uuid) to anon, authenticated;
