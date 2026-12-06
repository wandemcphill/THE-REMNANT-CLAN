-- ============================================================================
-- TRC integrity completion pass
-- - Company sponsor CRUD + operator RLS
-- - Campaign create/activate admin RPCs
-- - Mixed Ordinary + Promotional raffle ticket buy
-- - Company-sponsor Box Game auth matrix
-- - Verified TikTok → box_support_events bridge
-- - Gift host resolution for company sponsors
-- Keep payment_mode paused
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function private.is_sponsor_operator(p_sponsor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.trc_sponsor_operators o
    where o.sponsor_id = p_sponsor_id
      and o.user_id = auth.uid()
  );
$$;

create or replace function private.sponsor_owner_user_id(p_sponsor_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select o.user_id
  from public.trc_sponsor_operators o
  where o.sponsor_id = p_sponsor_id
    and o.role = 'owner'
  order by o.created_at asc
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- A. Company sponsor admin RPCs + operator visibility
-- ---------------------------------------------------------------------------
drop policy if exists trc_sponsor_operators_select on public.trc_sponsor_operators;
create policy trc_sponsor_operators_select on public.trc_sponsor_operators
  for select to authenticated
  using (
    user_id = auth.uid()
    or private.is_staff()
    or private.is_platform_owner()
    or private.is_sponsor_operator(sponsor_id)
  );

grant select on public.trc_sponsor_operators to authenticated;

create or replace function public.trc_sponsor_upsert(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p_payload->>'id', '')::uuid;
  v_slug text := lower(trim(coalesce(p_payload->>'slug', '')));
  v_name text := trim(coalesce(p_payload->>'company_name', ''));
  v_row public.trc_sponsors%rowtype;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised to manage sponsors';
  end if;
  if v_name = '' or v_slug = '' then
    raise exception 'company_name and slug required';
  end if;

  if v_id is null then
    insert into public.trc_sponsors (
      company_name, slug, logo_url, description, website,
      social_links, products, business_details, is_active, created_by
    ) values (
      v_name, v_slug,
      nullif(p_payload->>'logo_url', ''),
      nullif(p_payload->>'description', ''),
      nullif(p_payload->>'website', ''),
      coalesce(p_payload->'social_links', '{}'::jsonb),
      coalesce(p_payload->'products', '[]'::jsonb),
      coalesce(p_payload->'business_details', '{}'::jsonb),
      coalesce((p_payload->>'is_active')::boolean, true),
      v_uid
    )
    returning * into v_row;
  else
    update public.trc_sponsors
    set company_name = v_name,
        slug = v_slug,
        logo_url = coalesce(nullif(p_payload->>'logo_url', ''), logo_url),
        description = coalesce(nullif(p_payload->>'description', ''), description),
        website = coalesce(nullif(p_payload->>'website', ''), website),
        social_links = coalesce(p_payload->'social_links', social_links),
        products = coalesce(p_payload->'products', products),
        business_details = coalesce(p_payload->'business_details', business_details),
        is_active = coalesce((p_payload->>'is_active')::boolean, is_active)
    where id = v_id
    returning * into v_row;
    if not found then raise exception 'sponsor not found'; end if;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'slug', v_row.slug,
    'company_name', v_row.company_name,
    'is_active', v_row.is_active
  );
end;
$$;

revoke all on function public.trc_sponsor_upsert(jsonb) from public, anon;
grant execute on function public.trc_sponsor_upsert(jsonb) to authenticated;

create or replace function public.trc_sponsor_set_operator(
  p_sponsor_id uuid,
  p_user_id uuid,
  p_role text default 'operator'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised';
  end if;
  if p_role not in ('owner', 'operator') then
    raise exception 'role must be owner or operator';
  end if;

  insert into public.trc_sponsor_operators (sponsor_id, user_id, role)
  values (p_sponsor_id, p_user_id, p_role)
  on conflict (sponsor_id, user_id) do update
    set role = excluded.role;

  return jsonb_build_object('ok', true, 'sponsor_id', p_sponsor_id, 'user_id', p_user_id, 'role', p_role);
end;
$$;

revoke all on function public.trc_sponsor_set_operator(uuid, uuid, text) from public, anon;
grant execute on function public.trc_sponsor_set_operator(uuid, uuid, text) to authenticated;

create or replace function public.trc_sponsor_remove_operator(
  p_sponsor_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised';
  end if;
  delete from public.trc_sponsor_operators
  where sponsor_id = p_sponsor_id and user_id = p_user_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.trc_sponsor_remove_operator(uuid, uuid) from public, anon;
grant execute on function public.trc_sponsor_remove_operator(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- B. Campaign admin RPCs
-- ---------------------------------------------------------------------------
create or replace function public.trc_campaign_upsert(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p_payload->>'id', '')::uuid;
  v_code text := lower(trim(coalesce(p_payload->>'code', '')));
  v_title text := trim(coalesce(p_payload->>'title', ''));
  v_type text := coalesce(nullif(p_payload->>'campaign_type', ''), 'other');
  v_reward numeric(24,4) := coalesce((p_payload->>'reward_amount')::numeric, 0);
  v_budget numeric(24,4) := nullif(p_payload->>'budget_total', '')::numeric;
  v_max int := nullif(p_payload->>'max_recipients', '')::int;
  v_status text := coalesce(nullif(p_payload->>'status', ''), 'draft');
  v_row public.trc_promotional_campaigns%rowtype;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised to manage campaigns';
  end if;
  if v_code = '' or v_title = '' then raise exception 'code and title required'; end if;
  if v_reward <= 0 then raise exception 'reward_amount must be positive'; end if;
  if v_status not in ('draft', 'active', 'closed') then raise exception 'invalid status'; end if;
  if v_type not in (
    'website_visit','app_discovery','social_discovery','store_discovery',
    'survey','registration_task','other'
  ) then
    raise exception 'invalid campaign_type';
  end if;

  if v_id is null then
    if v_budget is null or v_budget <= 0 then raise exception 'budget_total required'; end if;
    if v_max is null or v_max <= 0 then raise exception 'max_recipients required'; end if;
    insert into public.trc_promotional_campaigns (
      code, title, campaign_type, reward_amount, budget_total, max_recipients,
      status, description, created_by
    ) values (
      v_code, v_title, v_type, v_reward, v_budget, v_max,
      v_status,
      nullif(p_payload->>'description', ''),
      v_uid
    )
    returning * into v_row;
  else
    update public.trc_promotional_campaigns
    set code = v_code,
        title = v_title,
        campaign_type = v_type,
        reward_amount = v_reward,
        budget_total = coalesce(v_budget, budget_total),
        max_recipients = coalesce(v_max, max_recipients),
        status = v_status,
        description = coalesce(nullif(p_payload->>'description', ''), description)
    where id = v_id
    returning * into v_row;
    if not found then raise exception 'campaign not found'; end if;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'code', v_row.code,
    'status', v_row.status,
    'reward_amount', v_row.reward_amount
  );
end;
$$;

revoke all on function public.trc_campaign_upsert(jsonb) from public, anon;
grant execute on function public.trc_campaign_upsert(jsonb) to authenticated;

create or replace function public.trc_campaign_set_status(
  p_campaign_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.trc_promotional_campaigns%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised';
  end if;
  if p_status not in ('draft', 'active', 'closed') then
    raise exception 'invalid status';
  end if;
  if p_status = 'closed' and not private.is_platform_owner() then
    -- keep close as owner-only (existing trc_campaign_close)
    raise exception 'only platform owner can close campaigns';
  end if;

  update public.trc_promotional_campaigns
  set status = p_status
  where id = p_campaign_id
  returning * into v_row;
  if not found then raise exception 'campaign not found'; end if;

  return jsonb_build_object('id', v_row.id, 'status', v_row.status);
end;
$$;

revoke all on function public.trc_campaign_set_status(uuid, text) from public, anon;
grant execute on function public.trc_campaign_set_status(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- C. Mixed Ordinary + Promotional raffle ticket purchasing
-- ---------------------------------------------------------------------------
alter table public.trc_raffle_purchases
  add column if not exists ordinary_amount numeric(24,4),
  add column if not exists promotional_amount numeric(24,4);

update public.trc_raffle_purchases
set ordinary_amount = coalesce(ordinary_amount, total_amount),
    promotional_amount = coalesce(promotional_amount, 0)
where ordinary_amount is null;

drop function if exists public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text);

create or replace function public.trc_raffle_buy_tickets(
  p_draw_id uuid,
  p_ticket_count integer,
  p_consent boolean,
  p_age_attested_18 boolean,
  p_idempotency_key text,
  p_promotional_amount numeric default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draw public.trc_raffle_draws%rowtype;
  v_existing int;
  v_total numeric(24, 4);
  v_fee numeric(24, 4);
  v_prize numeric(24, 4);
  v_promo numeric(24, 4) := round(coalesce(p_promotional_amount, 0), 4);
  v_ordinary numeric(24, 4);
  v_entry jsonb;
  v_alloc jsonb;
  v_purchase public.trc_raffle_purchases%rowtype;
  v_ticket_id uuid;
  i int;
  v_next int;
  v_ticket_ids uuid[] := '{}';
  v_key text := nullif(trim(p_idempotency_key), '');
  v_lock_key bigint;
  v_ord_bal numeric(24,4);
  v_promo_bal numeric(24,4);
  v_postings jsonb := '[]'::jsonb;
  v_fee_bps int;
begin
  if auth.uid() is null then
    raise exception 'sign in required';
  end if;
  if not coalesce(p_consent, false) or not coalesce(p_age_attested_18, false) then
    raise exception 'raffle consent and 18+ attestation required';
  end if;
  if p_ticket_count is null or p_ticket_count < 1 or p_ticket_count > 10 then
    raise exception 'ticket count must be 1..10';
  end if;
  if v_key is null then
    raise exception 'idempotency_key required';
  end if;
  if v_promo < 0 then
    raise exception 'promotional amount cannot be negative';
  end if;

  v_lock_key := ('x' || substr(md5(v_key), 1, 16))::bit(64)::bigint;
  perform pg_advisory_xact_lock(v_lock_key);

  select * into v_purchase
  from public.trc_raffle_purchases
  where idempotency_key = v_key;

  if found then
    if v_purchase.user_id is distinct from auth.uid() then
      raise exception 'idempotency key belongs to another account';
    end if;
    if v_purchase.draw_id is distinct from p_draw_id
       or v_purchase.ticket_count is distinct from p_ticket_count then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'purchase_id', v_purchase.id,
      'tickets', v_purchase.ticket_count,
      'debited', v_purchase.total_amount,
      'ordinary_amount', v_purchase.ordinary_amount,
      'promotional_amount', v_purchase.promotional_amount
    );
  end if;

  select * into v_draw
  from public.trc_raffle_draws
  where id = p_draw_id
  for update;

  if not found then
    raise exception 'draw not found';
  end if;

  perform private.trc_raffle_require_schedule(v_draw);

  if v_draw.seed_commit is null then
    raise exception 'seed commitment required before ticket sales';
  end if;
  if v_draw.status not in ('scheduled', 'open') then
    raise exception 'draw not open for sales';
  end if;
  if now() >= v_draw.sales_close_at then
    raise exception 'sales closed for this draw';
  end if;

  select count(*)::int into v_existing
  from public.trc_raffle_tickets
  where draw_id = p_draw_id and user_id = auth.uid();

  if v_existing + p_ticket_count > 10 then
    raise exception 'maximum 10 tickets per user per draw';
  end if;

  if not v_draw.config_frozen then
    update public.trc_raffle_draws
    set config_frozen = true,
        status = 'open'
    where id = p_draw_id;
  elsif v_draw.status = 'scheduled' then
    update public.trc_raffle_draws set status = 'open' where id = p_draw_id;
  end if;

  perform public.trc_raffle_freeze_fee(p_draw_id);
  select * into v_draw from public.trc_raffle_draws where id = p_draw_id;

  v_total := p_ticket_count * v_draw.ticket_price;
  if v_promo > v_total then
    raise exception 'promotional amount exceeds ticket total';
  end if;
  v_ordinary := v_total - v_promo;

  v_fee_bps := coalesce(v_draw.platform_fee_bps, 1000);
  v_fee := round(v_total * v_fee_bps / 10000.0, 4);
  v_prize := v_total - v_fee;

  perform public.trc_coin_ensure_user_accounts(auth.uid(), false);
  perform public.trc_coin_ensure_member_classifications(auth.uid());

  select coalesce(p.balance, 0) into v_ord_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || auth.uid()::text || ':trc_coin'
  for update of a;

  select coalesce(p.balance, 0) into v_promo_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || auth.uid()::text || ':trc_coin:promotional'
  for update of a;

  if v_ordinary > 0 and v_ord_bal < v_ordinary then
    raise exception 'insufficient Ordinary TRC for raffle entry';
  end if;
  if v_promo > 0 and v_promo_bal < v_promo then
    raise exception 'insufficient Promotional TRC for raffle entry';
  end if;

  if v_ordinary > 0 then
    v_postings := v_postings || jsonb_build_array(
      jsonb_build_object(
        'account_code', 'user:' || auth.uid()::text || ':trc_coin',
        'amount', -v_ordinary,
        'reason', 'raffle_entry_ordinary'
      )
    );
  end if;
  if v_promo > 0 then
    v_postings := v_postings || jsonb_build_array(
      jsonb_build_object(
        'account_code', 'user:' || auth.uid()::text || ':trc_coin:promotional',
        'amount', -v_promo,
        'reason', 'raffle_entry_promotional'
      )
    );
  end if;
  v_postings := v_postings || jsonb_build_array(
    jsonb_build_object(
      'account_code', 'platform:trc_coin:raffle_pool',
      'amount', v_total,
      'reason', 'raffle_entry_credit'
    )
  );

  perform set_config('trc.finance_rpc', '1', true);

  v_entry := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key,
    'reference', 'RAFFLE-' || substr(md5(v_key), 1, 16),
    'reason', case
      when v_promo > 0 and v_ordinary > 0 then 'raffle_entry_mixed'
      when v_promo > 0 then 'raffle_entry_promotional'
      else 'raffle_entry_ordinary'
    end,
    'source_tag', 'raffle_entry',
    'actor_user_id', auth.uid(),
    'metadata', jsonb_build_object(
      'ordinary_amount', v_ordinary,
      'promotional_amount', v_promo,
      'draw_id', p_draw_id
    ),
    'postings', v_postings
  ));

  if coalesce((v_entry->>'replayed')::boolean, false) then
    raise exception 'ledger idempotency replay without purchase record — manual recovery required';
  end if;

  v_alloc := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key || ':alloc',
    'reference', 'RAFFLE-ALLOC-' || substr(md5(v_key), 1, 12),
    'reason', 'raffle_allocation',
    'source_tag', 'raffle_entry',
    'actor_user_id', auth.uid(),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:raffle_pool', 'amount', -v_total),
      jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_fee),
      jsonb_build_object('account_code', 'platform:trc_coin:prize_payable', 'amount', v_prize)
    )
  ));

  select coalesce(max(ticket_number), 0) into v_next
  from public.trc_raffle_tickets
  where draw_id = p_draw_id and user_id = auth.uid();

  for i in 1..p_ticket_count loop
    insert into public.trc_raffle_tickets (
      draw_id, user_id, ticket_number, purchase_txn_id, consent_accepted_at, age_attested_18
    ) values (
      p_draw_id, auth.uid(), v_next + i, (v_entry->>'transaction_id')::uuid, now(), true
    )
    returning id into v_ticket_id;
    v_ticket_ids := array_append(v_ticket_ids, v_ticket_id);
  end loop;

  insert into public.trc_raffle_purchases (
    draw_id, user_id, idempotency_key, ticket_count, ticket_price,
    total_amount, fee_amount, prize_amount, entry_txn_id, alloc_txn_id,
    ordinary_amount, promotional_amount
  ) values (
    p_draw_id, auth.uid(), v_key, p_ticket_count, v_draw.ticket_price,
    v_total, v_fee, v_prize,
    (v_entry->>'transaction_id')::uuid,
    (v_alloc->>'transaction_id')::uuid,
    v_ordinary, v_promo
  )
  returning * into v_purchase;

  update public.trc_raffle_draws
  set gross_pool = gross_pool + v_total,
      fee_amount = fee_amount + v_fee,
      prize_pool = prize_pool + v_prize
  where id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'purchase_id', v_purchase.id,
    'tickets', p_ticket_count,
    'debited', v_total,
    'ordinary_amount', v_ordinary,
    'promotional_amount', v_promo,
    'ticket_ids', to_jsonb(v_ticket_ids)
  );
end;
$$;

revoke all on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text, numeric)
  from public, anon;
grant execute on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text, numeric)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- D. Company-sponsor Box Game auth matrix
-- ---------------------------------------------------------------------------
create or replace function public.trc_box_feature_entry(
  p_application_id uuid,
  p_host_page_type text,
  p_host_page_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_app public.box_applications%rowtype;
  v_event public.box_events%rowtype;
  v_allowed boolean := false;
  v_id uuid;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if p_host_page_type not in ('main', 'affiliate', 'gifter', 'sponsor') then
    raise exception 'invalid host page type';
  end if;

  select * into v_app from public.box_applications where id = p_application_id;
  if not found then raise exception 'entry not found'; end if;
  select * into v_event from public.box_events where id = v_app.event_id;
  if not found then raise exception 'event not found'; end if;

  if p_host_page_type = 'main' then
    select private.is_staff() into v_allowed;
  elsif p_host_page_type = 'affiliate' then
    select private.is_affiliate_staff(p_host_page_id) into v_allowed;
  elsif p_host_page_type = 'gifter' then
    v_allowed := exists (
      select 1 from public.profiles p
      where p.id = v_uid and p.id = p_host_page_id and p.role = 'gifter'
    ) or private.is_staff();
  elsif p_host_page_type = 'sponsor' then
    v_allowed := private.is_staff()
      or exists (
        select 1 from public.profiles p
        where p.id = v_uid and p.id = p_host_page_id and p.role = 'partner'
      )
      or private.is_sponsor_operator(p_host_page_id);
  end if;

  if not coalesce(v_allowed, false) then
    raise exception 'not authorised to feature on this page';
  end if;

  insert into public.box_entry_features (
    event_id, application_id, host_page_type, host_page_id, featured_by_user_id
  )
  values (
    v_event.id, v_app.id, p_host_page_type, p_host_page_id, v_uid
  )
  on conflict (application_id, host_page_type, host_page_id) do update
    set featured_by_user_id = excluded.featured_by_user_id
  returning id into v_id;

  return jsonb_build_object(
    'feature_id', v_id,
    'event_id', v_event.id,
    'application_id', v_app.id,
    'host_page_type', p_host_page_type,
    'host_page_id', p_host_page_id,
    'beneficiary_profile_id', coalesce(v_app.beneficiary_profile_id, v_app.user_id)
  );
end;
$$;

revoke all on function public.trc_box_feature_entry(uuid, text, uuid) from public, anon;
grant execute on function public.trc_box_feature_entry(uuid, text, uuid) to authenticated;

-- Allow sponsor operators / gifters to insert hosted Box events via RPC
create or replace function public.trc_box_create_hosted_event(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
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

  if v_host_type = 'main' then
    v_allowed := private.is_staff();
    v_host_id := coalesce(v_host_id, v_uid);
  elsif v_host_type = 'affiliate' then
    v_host_id := coalesce(v_host_id, v_affiliate);
    if v_host_id is null then raise exception 'affiliate host_page_id required'; end if;
    v_allowed := private.is_affiliate_staff(v_host_id) or private.is_staff();
    v_affiliate := v_host_id;
  elsif v_host_type = 'gifter' then
    v_host_id := coalesce(v_host_id, v_uid);
    v_allowed := private.is_staff() or exists (
      select 1 from public.profiles p where p.id = v_uid and p.id = v_host_id and p.role = 'gifter'
    );
  elsif v_host_type = 'sponsor' then
    if v_host_id is null then raise exception 'sponsor host_page_id required'; end if;
    v_allowed := private.is_staff()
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
    description, starts_at, max_contestants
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
    coalesce(nullif(p_payload->>'max_contestants', '')::int, 20)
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

-- ---------------------------------------------------------------------------
-- E. Verified TikTok → Box support ingestion
-- ---------------------------------------------------------------------------
create or replace function public.trc_box_ingest_tiktok_support(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app_id uuid := (p_payload->>'box_application_id')::uuid;
  v_coins numeric(24,4) := round((p_payload->>'tiktok_coins')::numeric, 4);
  v_ext text := nullif(trim(p_payload->>'external_event_id'), '');
  v_tiktok_gift_id uuid := nullif(p_payload->>'tiktok_gift_event_id', '')::uuid;
  v_app public.box_applications%rowtype;
  v_event public.box_events%rowtype;
  v_support_id uuid;
  v_existing uuid;
begin
  if auth.uid() is null and auth.role() is distinct from 'service_role' then
    raise exception 'authentication required';
  end if;
  if auth.role() is distinct from 'service_role' and not private.is_staff() then
    raise exception 'only staff or service role may ingest verified TikTok support';
  end if;
  if v_app_id is null then raise exception 'box_application_id required'; end if;
  if v_coins is null or v_coins <= 0 then raise exception 'tiktok_coins must be positive'; end if;
  if v_ext is null then raise exception 'external_event_id required for verified ingestion'; end if;

  select id into v_existing
  from public.box_support_events
  where source = 'tiktok_external' and external_event_id = v_ext;
  if found then
    return jsonb_build_object('support_event_id', v_existing, 'idempotent', true);
  end if;

  select * into v_app from public.box_applications where id = v_app_id for update;
  if not found then raise exception 'contestant entry not found'; end if;
  select * into v_event from public.box_events where id = v_app.event_id;
  if not found then raise exception 'box event not found'; end if;

  insert into public.box_support_events (
    event_id, application_id, source, coin_units, external_event_id,
    actor_user_id, metadata
  ) values (
    v_event.id, v_app.id, 'tiktok_external', v_coins, v_ext,
    auth.uid(),
    jsonb_build_object(
      'tiktok_gift_event_id', v_tiktok_gift_id,
      'verified', true,
      'sender_handle', p_payload->>'sender_handle',
      'gift_name', p_payload->>'gift_name'
    )
  )
  returning id into v_support_id;

  update public.box_applications
  set support_tiktok_coins = coalesce(support_tiktok_coins, 0) + v_coins
  where id = v_app.id;

  return jsonb_build_object(
    'support_event_id', v_support_id,
    'application_id', v_app.id,
    'tiktok_coins', v_coins,
    'idempotent', false
  );
end;
$$;

revoke all on function public.trc_box_ingest_tiktok_support(jsonb) from public, anon;
grant execute on function public.trc_box_ingest_tiktok_support(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- F. Keep payments paused
-- ---------------------------------------------------------------------------
update public.trc_coin_finance_settings
set payment_mode = 'paused',
    paystack_enabled = false,
    korapay_enabled = false
where true;
