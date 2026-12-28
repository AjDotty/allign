-- Private clips for the players' page, cut from the match video in the tagger.
--
-- match_events.clip_url (public links from the Metrica import) is unchanged. These clips live in a
-- private bucket, so the path alone can't be opened: the app makes short-lived links for members.

alter table match_events
  add column if not exists clip_path   text,                            -- player-clips/<organisation>/<match>/<file>.mp4
  add column if not exists clip_start  numeric(8,2),                    -- match time the clip covers (s)
  add column if not exists clip_end    numeric(8,2),
  add column if not exists clip_hidden boolean not null default false;  -- true = not shown to the player

insert into storage.buckets (id, name, public, allowed_mime_types)
values ('player-clips', 'player-clips', false, array['video/mp4'])
on conflict (id) do update set public = false;

-- The first folder is the organisation, so access follows the active workspace.
drop policy if exists "Members read player clips" on storage.objects;
drop policy if exists "Staff add player clips" on storage.objects;
drop policy if exists "Staff replace player clips" on storage.objects;
drop policy if exists "Staff delete player clips" on storage.objects;

create policy "Members read player clips" on storage.objects for select to authenticated
  using (bucket_id = 'player-clips'
    and (storage.foldername(name))[1] = any (public.get_my_organisation_ids()::text[]));

create policy "Staff add player clips" on storage.objects for insert to authenticated
  with check (bucket_id = 'player-clips' and not public.is_tagger()
    and (storage.foldername(name))[1] = any (public.get_my_organisation_ids()::text[]));

create policy "Staff replace player clips" on storage.objects for update to authenticated
  using (bucket_id = 'player-clips' and not public.is_tagger()
    and (storage.foldername(name))[1] = any (public.get_my_organisation_ids()::text[]))
  with check (bucket_id = 'player-clips' and not public.is_tagger()
    and (storage.foldername(name))[1] = any (public.get_my_organisation_ids()::text[]));

create policy "Staff delete player clips" on storage.objects for delete to authenticated
  using (bucket_id = 'player-clips' and not public.is_tagger()
    and (storage.foldername(name))[1] = any (public.get_my_organisation_ids()::text[]));
