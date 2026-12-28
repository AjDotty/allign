-- Staff mark a highlight request as ready once its videos are saved in the private player-clips
-- bucket (<organisation>/reels/<request>/<format>.mp4). Whoever asked for it is told.

create or replace function finish_highlight_reel(p_request_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_req   highlight_requests%rowtype;
  v_name  text;
begin
  select * into v_req from highlight_requests
  where id = p_request_id and organisation_id = any (get_my_organisation_ids());
  if not found or not exists (
    select 1 from organisation_members om join members m on m.id = om.member_id
    where m.user_id = auth.uid() and om.organisation_id = v_req.organisation_id
      and om.role in ('owner', 'admin', 'head_coach', 'analyst', 'coach')
  ) then
    raise exception 'You don’t have permission to finish this request' using errcode = '42501';
  end if;

  update highlight_requests set status = 'ready' where id = v_req.id;

  select name into v_name from players where id = v_req.player_id;
  insert into notifications (organisation_id, user_id, kind, match_id, title, body)
  select v_req.organisation_id, m.user_id, 'highlight_ready', v_req.match_id,
         v_name || '’s highlight reel is ready', 'Download it from the player’s page.'
  from members m
  where m.id = v_req.requested_by and m.user_id is not null and m.user_id <> auth.uid()
    and v_req.status <> 'ready'; -- making a video again doesn't tell them twice
end $$;

revoke execute on function finish_highlight_reel(uuid) from public, anon;
grant execute on function finish_highlight_reel(uuid) to authenticated;
