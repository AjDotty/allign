-- Allign tagger, part 2: shared tagging templates, player ids on events, and the link
-- from tagger events into the VEI layer (match_events).
--
--   * tagger_templates: the code window (codes, label groups, keys) shared by everyone in
--     an organisation, like a Sportscode/Metrica code window. Stored as jsonb so the
--     template format can grow without migrations.
--   * events.player_id: which squad player an event belongs to (events.player keeps the
--     display name, and is still used for opposition players, who have no id).
--   * match_events.tagger_event_id: set when a match_events row was sent from the tagger,
--     so re-sending updates the same row instead of duplicating it. Deleting the tagger
--     event removes its VEI row.

-- ─── tagger_templates ────────────────────────────────────────────────────────

create table if not exists tagger_templates (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references organisations(id) on delete cascade,
  name             text not null,
  template         jsonb not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  updated_by       uuid default auth.uid(),
  unique (organisation_id, name)
);

create index if not exists tagger_templates_org_idx on tagger_templates(organisation_id);

drop trigger if exists tagger_templates_touch_updated_at on tagger_templates;
create trigger tagger_templates_touch_updated_at
  before update on tagger_templates
  for each row execute function events_touch_updated_at();

alter table tagger_templates enable row level security;

drop policy if exists "org members can read tagger templates"   on tagger_templates;
drop policy if exists "org members can insert tagger templates" on tagger_templates;
drop policy if exists "org members can update tagger templates" on tagger_templates;
drop policy if exists "org members can delete tagger templates" on tagger_templates;

create policy "org members can read tagger templates"
  on tagger_templates for select
  using (exists (
    select 1 from organisation_members om join members m on m.id = om.member_id
    where om.organisation_id = tagger_templates.organisation_id and m.user_id = auth.uid()
  ));

create policy "org members can insert tagger templates"
  on tagger_templates for insert
  with check (exists (
    select 1 from organisation_members om join members m on m.id = om.member_id
    where om.organisation_id = tagger_templates.organisation_id and m.user_id = auth.uid()
  ));

create policy "org members can update tagger templates"
  on tagger_templates for update
  using (exists (
    select 1 from organisation_members om join members m on m.id = om.member_id
    where om.organisation_id = tagger_templates.organisation_id and m.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from organisation_members om join members m on m.id = om.member_id
    where om.organisation_id = tagger_templates.organisation_id and m.user_id = auth.uid()
  ));

create policy "org members can delete tagger templates"
  on tagger_templates for delete
  using (exists (
    select 1 from organisation_members om join members m on m.id = om.member_id
    where om.organisation_id = tagger_templates.organisation_id and m.user_id = auth.uid()
  ));

-- ─── events.player_id ────────────────────────────────────────────────────────

alter table events
  add column if not exists player_id uuid references players(id) on delete set null;

create index if not exists events_player_id_idx on events(player_id);

-- ─── match_events.tagger_event_id ────────────────────────────────────────────

alter table match_events
  add column if not exists tagger_event_id uuid references events(id) on delete cascade;

create unique index if not exists match_events_tagger_event_id_key on match_events(tagger_event_id);
