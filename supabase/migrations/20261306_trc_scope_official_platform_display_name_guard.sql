-- Scope official 'MUMCY IMISI' display-name normalization strictly to the
-- canonical founder identity (public.trc_official_platform_profile_id()), so
-- additional super-admin accounts with role = 'mumcy_imisi' keep their own
-- display_name while preserving 'MUMCY IMISI' on the founder profile.
create or replace function private.guard_official_platform_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_official_id uuid;
begin
  if new.role = 'mumcy_imisi'::public.clan_role then
    v_official_id := public.trc_official_platform_profile_id();
    if v_official_id is null or new.id = v_official_id then
      new.display_name := 'MUMCY IMISI';
    end if;
  end if;
  return new;
end;
$$;
