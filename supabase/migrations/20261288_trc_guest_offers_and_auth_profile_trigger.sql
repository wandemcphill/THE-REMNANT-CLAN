-- FUND-02: guests must be able to browse active P2P offers on /marketplace/buy.
-- Prior policy was authenticated-only, so anon SSR returned an empty book while
-- the UI still said "Browse freely".
--
-- AUTH-01: version private.handle_new_auth_user + AFTER INSERT trigger on auth.users
-- so migration-replay / fresh environments create profiles on signup (signup UI
-- only UPDATEs the row the trigger inserts).

-- ---------------------------------------------------------------------------
-- Guest-readable active offer book
-- ---------------------------------------------------------------------------
grant select on table public.trc_trader_offers to anon, authenticated;

drop policy if exists trc_offers_select on public.trc_trader_offers;
create policy trc_offers_select on public.trc_trader_offers
  for select to anon, authenticated
  using (
    status = 'active'
    or (auth.uid() is not null and trader_user_id = auth.uid())
    or private.is_platform_owner()
  );

-- ---------------------------------------------------------------------------
-- Auth → profile bootstrap (idempotent with live baseline)
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_username text;
  v_display text;
  v_tiktok text;
  v_city text;
  v_country text;
  v_bio text;
  v_bday smallint;
  v_bmonth smallint;
begin
  v_username := coalesce(
    nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'username', ''), '[^a-zA-Z0-9_.-]', '', 'g'), ''),
    'clan_' || substr(replace(new.id::text, '-', ''), 1, 8)
  );
  v_display := coalesce(nullif(trim(coalesce(new.raw_user_meta_data->>'display_name', '')), ''), v_username);
  v_tiktok := nullif(trim(coalesce(new.raw_user_meta_data->>'tiktok_handle', '')), '');
  v_city := nullif(trim(coalesce(new.raw_user_meta_data->>'city', '')), '');
  v_country := coalesce(nullif(trim(coalesce(new.raw_user_meta_data->>'country', '')), ''), 'Nigeria');
  v_bio := nullif(trim(coalesce(new.raw_user_meta_data->>'bio', '')), '');

  begin
    v_bday := nullif(new.raw_user_meta_data->>'birth_day', '')::smallint;
  exception when others then
    v_bday := null;
  end;

  begin
    v_bmonth := nullif(new.raw_user_meta_data->>'birth_month', '')::smallint;
  exception when others then
    v_bmonth := null;
  end;

  insert into public.profiles (
    id, username, display_name, tiktok_handle, city, country, bio, birth_day, birth_month, role
  ) values (
    new.id,
    v_username,
    v_display,
    coalesce(v_tiktok, '@' || v_username),
    v_city,
    v_country,
    v_bio,
    v_bday,
    v_bmonth,
    'member'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function private.handle_new_auth_user();
