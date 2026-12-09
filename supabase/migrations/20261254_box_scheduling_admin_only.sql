-- Box Game scheduling follows PRD section 5 and 6.3: the Dynamic Box Game Builder belongs to
-- Mumcy Imisi and Chief Moderators. Moderators keep roster management (trc_box_set_entry_status,
-- trc_box_publish_event_entries) but no longer create or schedule Box Game events.
-- Affiliate owners still schedule their own affiliate-hosted events, and sponsor operators still
-- schedule their sponsor-hosted events. Both paths are kept, with the staff fallback removed.
--
-- The function body below is the 20261238 definition with these changes:
--   * `private.is_staff()` replaced by `private.is_admin()` (Mumcy Imisi or Chief Moderator);
--   * a caller-supplied affiliate_id is dropped for every non-affiliate host (security review);
--   * search_path pinned to '' (every reference is schema-qualified).
-- Security review: REQUEST_CHANGES on the first draft (affiliate RLS spoofing, affiliate_id
-- injection). Both are fixed in this version.

create or replace function public.trc_box_create_hosted_event(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_host_type text := coalesce(nullif(p_payload->>'host_page_type', ''), 'main');
  v_host_id uuid := nullif(p_payload->>'host_page_id', '')::uuid;
  v_category uuid := (p_payload->>'category_id')::uuid;
  v_title text := trim(coalesce(p_payload->>'title', ''));
  v_affiliate uuid := nullif(p_payload->>'affiliate_id', '')::uuid;
  v_allowed boolean := false;
  v_id uuid;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_title = '' or v_category is null then
    raise exception 'title and category_id required';
  end if;
  if v_host_type not in ('main', 'affiliate', 'gifter', 'sponsor') then
    raise exception 'invalid host_page_type';
  end if;
  -- Only affiliate-hosted events may carry an affiliate_id. A caller-supplied affiliate_id on any
  -- other host would place the event inside another community's arena.
  if v_host_type <> 'affiliate' then
    v_affiliate := null;
  end if;

  if v_host_type = 'main' then
    v_allowed := private.is_admin();
    v_host_id := coalesce(v_host_id, v_uid);
  elsif v_host_type = 'affiliate' then
    v_host_id := coalesce(v_host_id, v_affiliate);
    if v_host_id is null then raise exception 'affiliate host_page_id required'; end if;
    v_allowed := private.is_affiliate_staff(v_host_id) or private.is_admin();
    v_affiliate := v_host_id;
  elsif v_host_type = 'gifter' then
    v_host_id := coalesce(v_host_id, v_uid);
    v_allowed := private.is_admin() or exists (
      select 1 from public.profiles p where p.id = v_uid and p.id = v_host_id and p.role = 'gifter'
    );
  elsif v_host_type = 'sponsor' then
    if v_host_id is null then raise exception 'sponsor host_page_id required'; end if;
    v_allowed := private.is_admin()
      or private.is_sponsor_operator(v_host_id)
      or exists (
        select 1 from public.profiles p
        where p.id = v_uid and p.id = v_host_id and p.role = 'partner'
      );
  end if;

  if not coalesce(v_allowed, false) then
    raise exception 'not authorised to create Box Game for this host';
  end if;

  insert into public.box_events (
    title, category_id, status, created_by, affiliate_id,
    host_page_type, host_page_id,
    support_target_coins, winner_rule,
    description, starts_at, max_contestants,
    previous_event_id, voting_closes_at
  ) values (
    v_title,
    v_category,
    coalesce(nullif(p_payload->>'status', ''), 'open'),
    v_uid,
    v_affiliate,
    v_host_type,
    v_host_id,
    nullif(p_payload->>'support_target_coins', '')::numeric,
    coalesce(nullif(p_payload->>'winner_rule', ''), 'votes'),
    coalesce(nullif(p_payload->>'description', ''), v_title),
    coalesce(nullif(p_payload->>'starts_at', '')::timestamptz, now()),
    coalesce(nullif(p_payload->>'max_contestants', '')::int, 20),
    nullif(p_payload->>'previous_event_id', '')::uuid,
    nullif(p_payload->>'voting_closes_at', '')::timestamptz
  )
  returning id into v_id;

  return jsonb_build_object(
    'event_id', v_id,
    'host_page_type', v_host_type,
    'host_page_id', v_host_id
  );
end;
$$;

revoke all on function public.trc_box_create_hosted_event(jsonb) from public, anon;
grant execute on function public.trc_box_create_hosted_event(jsonb) to authenticated;

-- Direct inserts (PostgREST) follow the same rule as the RPC. Main-host events need Mumcy or a Chief
-- Moderator. Affiliate-hosted events need affiliate staff, and the row must be bound to that same
-- affiliate as its host (host_page_type = 'affiliate', host_page_id = affiliate_id). Without that
-- binding, affiliate staff could publish as the main platform or as another host.
drop policy if exists box_events_insert_staff on public.box_events;
create policy box_events_insert_staff on public.box_events
  for insert to authenticated
  with check (
    (
      affiliate_id is null
      and host_page_type = 'main'
      and (select private.is_admin())
    )
    or (
      affiliate_id is not null
      and host_page_type = 'affiliate'
      and host_page_id = box_events.affiliate_id
      and (select private.is_affiliate_staff(box_events.affiliate_id))
    )
  );
