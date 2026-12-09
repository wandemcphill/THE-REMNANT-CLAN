-- Public seal verification without exposing seal_serial_code to anon.
--
-- /verify/[serial] looked up profiles by seal_serial_code directly. Once anon loses
-- SELECT on that column (20261249), the lookup moves here. The function returns only
-- the fields the verify page shows, and only for an exact (case-insensitive) serial match.
--
-- This migration is additive and safe to apply before the app change is deployed.

create or replace function public.trc_verify_clan_seal(p_serial text)
returns table (
  seal_serial_code text,
  username text,
  display_name text,
  avatar_url text,
  tiktok_handle text,
  role public.clan_role,
  is_subscriber boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.seal_serial_code,
         p.username,
         p.display_name,
         p.avatar_url,
         p.tiktok_handle,
         p.role,
         p.is_subscriber
  from public.profiles p
  where p.seal_serial_code is not null
    and upper(p.seal_serial_code) = upper(btrim(p_serial))
  limit 1;
$$;

revoke all on function public.trc_verify_clan_seal(text) from public;
grant execute on function public.trc_verify_clan_seal(text) to anon, authenticated, service_role;
