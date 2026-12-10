-- Fix follow notification recipient for company sponsor pages.
-- Prior logic treated sponsor target_id as a profiles.id. Company
-- sponsor UUIDs (trc_sponsors.id) are not profile ids, so INSERT into
-- trc_notifications failed FK and rolled back the follow.

create or replace function private.trg_notify_on_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  if new.target_type = 'platform' then
    return new;
  end if;

  if new.target_type in ('gifter', 'member') then
    v_owner := new.target_id;
  elsif new.target_type = 'sponsor' then
    -- Legacy partner profile page
    select p.id
      into v_owner
    from public.profiles p
    where p.id = new.target_id
      and p.role = 'partner';

    -- Company sponsor page → notify creator, else an assigned owner operator
    if v_owner is null and to_regclass('public.trc_sponsors') is not null then
      select s.created_by
        into v_owner
      from public.trc_sponsors s
      where s.id = new.target_id;

      if v_owner is null and to_regclass('public.trc_sponsor_operators') is not null then
        select o.user_id
          into v_owner
        from public.trc_sponsor_operators o
        where o.sponsor_id = new.target_id
          and o.role = 'owner'
        order by o.created_at asc
        limit 1;
      end if;
    end if;
  elsif new.target_type = 'affiliate' then
    select owner_id into v_owner from public.affiliate_communities where id = new.target_id;
  end if;

  if v_owner is not null and v_owner is distinct from new.follower_user_id then
    -- Only notify when recipient is a real profile (defensive)
    if exists (select 1 from public.profiles p where p.id = v_owner) then
      perform public.trc_notify(
        v_owner,
        new.follower_user_id,
        'follow',
        'New follower',
        'Someone followed your page',
        'trc_page_follows',
        new.id,
        jsonb_build_object('target_type', new.target_type, 'target_id', new.target_id),
        'follow:' || new.id::text
      );
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.trg_notify_on_follow() from public, anon, authenticated;
