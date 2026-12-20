-- Preserve the canonical TRC profile photo on Ludo seats so the trusted game iframe
-- can display real player identities. Photo URLs are populated from public.profiles by
-- the server only; AI seats and flagged/missing photos remain NULL.
alter table public.trc_ludo_match_players
  add column if not exists profile_photo_url text;

-- Backfill existing seats, but never surface a photo that moderation has flagged.
update public.trc_ludo_match_players as seat
set profile_photo_url = case
  when profile.profile_photo_flagged then null
  else profile.avatar_url
end
from public.profiles as profile
where seat.user_id = profile.id;

-- Keep active and historical seat metadata in sync if a member changes or removes a photo.
create or replace function public.trc_sync_ludo_match_player_profile_photo()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  update public.trc_ludo_match_players
  set profile_photo_url = case
    when new.profile_photo_flagged then null
    else new.avatar_url
  end
  where user_id = new.id;
  return new;
end;
$$;

revoke all on function public.trc_sync_ludo_match_player_profile_photo() from public, anon, authenticated;

drop trigger if exists trc_sync_ludo_match_player_profile_photo on public.profiles;
create trigger trc_sync_ludo_match_player_profile_photo
after update of avatar_url, profile_photo_flagged on public.profiles
for each row
execute function public.trc_sync_ludo_match_player_profile_photo();
