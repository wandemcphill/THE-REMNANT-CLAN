-- ============================================================================
-- PR B: Company-owned treasury + sponsor operator spend permissions
-- Admin funding (owner-authorised) through ledger; no Paystack/Korapay enablement
-- Wire raffle company sponsorship to company:{id}:trc_coin
-- Keep payment_mode paused
-- ============================================================================

-- Expand account_kind for company treasury
do $$
declare
  v_con text;
begin
  select con.conname into v_con
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'trc_coin_accounts'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%account_kind%';

  if v_con is not null then
    execute format('alter table public.trc_coin_accounts drop constraint %I', v_con);
  end if;

  alter table public.trc_coin_accounts
    add constraint trc_coin_accounts_account_kind_chk check (account_kind in (
      'treasury',
      'treasury_reservation',
      'user',
      'user_escrow',
      'user_promotional',
      'user_withdrawable_prize',
      'trader',
      'trader_escrow',
      'p2p_escrow',
      'raffle_pool',
      'prize_payable',
      'platform_fee',
      'promotional_allocation',
      'opening_contra',
      'system',
      'company'
    ));
exception when duplicate_object then null;
end $$;

alter table public.trc_sponsor_operators
  add column if not exists can_manage_profile boolean not null default true;
alter table public.trc_sponsor_operators
  add column if not exists can_spend_treasury boolean not null default false;

update public.trc_sponsor_operators
set can_spend_treasury = true,
    can_manage_profile = true
where role = 'owner';

create table if not exists public.trc_company_treasury_events (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.trc_sponsors(id) on delete restrict,
  event_type text not null check (event_type in (
    'admin_fund', 'raffle_sponsorship', 'gift_debit', 'adjustment'
  )),
  amount numeric(24,4) not null,
  actor_user_id uuid references public.profiles(id) on delete set null,
  ledger_transaction_id uuid references public.trc_coin_transactions(id) on delete restrict,
  reference text not null unique,
  idempotency_key text not null unique,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists trc_company_treasury_events_sponsor_idx
  on public.trc_company_treasury_events (sponsor_id, created_at desc);

alter table public.trc_company_treasury_events enable row level security;

drop policy if exists trc_company_treasury_events_staff on public.trc_company_treasury_events;
create policy trc_company_treasury_events_staff on public.trc_company_treasury_events
  for select to authenticated
  using (
    private.is_staff()
    or private.is_platform_owner()
    or exists (
      select 1 from public.trc_sponsor_operators o
      where o.sponsor_id = trc_company_treasury_events.sponsor_id
        and o.user_id = auth.uid()
    )
  );

grant select on public.trc_company_treasury_events to authenticated;
grant all on public.trc_company_treasury_events to service_role;

create or replace function public.trc_coin_ensure_company_accounts(p_sponsor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_id uuid;
begin
  if p_sponsor_id is null then raise exception 'sponsor_id required'; end if;
  if not exists (select 1 from public.trc_sponsors where id = p_sponsor_id) then
    raise exception 'sponsor not found';
  end if;

  v_code := 'company:' || p_sponsor_id::text || ':trc_coin';

  insert into public.trc_coin_accounts (
    code, owner_user_id, account_kind, asset_unit, allow_negative, metadata
  ) values (
    v_code, null, 'company', 'trc_coin', false,
    jsonb_build_object('sponsor_id', p_sponsor_id, 'role', 'company_treasury')
  )
  on conflict (code) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.trc_coin_accounts where code = v_code;
  end if;

  insert into public.trc_coin_balance_projections (account_id, balance)
  values (v_id, 0)
  on conflict (account_id) do nothing;

  return jsonb_build_object(
    'sponsor_id', p_sponsor_id,
    'wallet_code', v_code,
    'account_id', v_id
  );
end;
$$;

revoke all on function public.trc_coin_ensure_company_accounts(uuid) from public, anon;
grant execute on function public.trc_coin_ensure_company_accounts(uuid) to authenticated, service_role;

-- Ensure treasury on sponsor create/update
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
  v_accounts jsonb;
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

  v_accounts := public.trc_coin_ensure_company_accounts(v_row.id);

  return jsonb_build_object(
    'id', v_row.id,
    'slug', v_row.slug,
    'company_name', v_row.company_name,
    'is_active', v_row.is_active,
    'treasury_code', v_accounts->>'wallet_code'
  );
end;
$$;

revoke all on function public.trc_sponsor_upsert(jsonb) from public, anon;
grant execute on function public.trc_sponsor_upsert(jsonb) to authenticated;

-- Drop prior 3-arg signature so a single 5-arg function with defaults remains
drop function if exists public.trc_sponsor_set_operator(uuid, uuid, text);

create or replace function public.trc_sponsor_set_operator(
  p_sponsor_id uuid,
  p_user_id uuid,
  p_role text default 'operator',
  p_can_manage_profile boolean default null,
  p_can_spend_treasury boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_manage boolean;
  v_spend boolean;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised';
  end if;
  if p_role not in ('owner', 'operator') then
    raise exception 'role must be owner or operator';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'member not found';
  end if;

  v_manage := coalesce(p_can_manage_profile, true);
  v_spend := coalesce(
    p_can_spend_treasury,
    case when p_role = 'owner' then true else false end
  );
  if p_role = 'owner' then
    v_spend := true;
    v_manage := true;
  end if;

  insert into public.trc_sponsor_operators (
    sponsor_id, user_id, role, can_manage_profile, can_spend_treasury
  ) values (
    p_sponsor_id, p_user_id, p_role, v_manage, v_spend
  )
  on conflict (sponsor_id, user_id) do update
    set role = excluded.role,
        can_manage_profile = excluded.can_manage_profile,
        can_spend_treasury = excluded.can_spend_treasury;

  perform public.trc_coin_ensure_company_accounts(p_sponsor_id);

  return jsonb_build_object(
    'ok', true,
    'sponsor_id', p_sponsor_id,
    'user_id', p_user_id,
    'role', p_role,
    'can_manage_profile', v_manage,
    'can_spend_treasury', v_spend
  );
end;
$$;

revoke all on function public.trc_sponsor_set_operator(uuid, uuid, text, boolean, boolean) from public, anon;
grant execute on function public.trc_sponsor_set_operator(uuid, uuid, text, boolean, boolean) to authenticated;

-- Member search for operator assignment (staff only)
create or replace function public.trc_profile_search_members(p_query text, p_limit int default 20)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_q text := lower(trim(coalesce(p_query, '')));
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised';
  end if;
  if length(v_q) < 2 then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id,
      'username', p.username,
      'display_name', p.display_name,
      'role', p.role
    ) order by p.username)
    from (
      select id, username, display_name, role
      from public.profiles
      where lower(username) like '%' || v_q || '%'
         or lower(coalesce(display_name, '')) like '%' || v_q || '%'
      order by username
      limit v_limit
    ) p
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.trc_profile_search_members(text, int) from public, anon;
grant execute on function public.trc_profile_search_members(text, int) to authenticated;

-- Owner-authorised admin funding: platform treasury → company treasury
create or replace function public.trc_company_treasury_admin_fund(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sponsor_id uuid := (p_payload->>'sponsor_id')::uuid;
  v_amount numeric(24,4) := round((p_payload->>'amount')::numeric, 4);
  v_idem text := nullif(trim(p_payload->>'idempotency_key'), '');
  v_note text := nullif(trim(p_payload->>'note'), '');
  v_code text;
  v_bal numeric(24,4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_existing public.trc_company_treasury_events%rowtype;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if not private.is_platform_owner() then
    raise exception 'only platform owner can fund company treasury';
  end if;
  if v_sponsor_id is null then raise exception 'sponsor_id required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'amount must be positive'; end if;
  if v_idem is null or length(v_idem) < 8 then raise exception 'idempotency key required'; end if;

  select * into v_existing from public.trc_company_treasury_events where idempotency_key = v_idem;
  if found then
    return jsonb_build_object(
      'idempotent', true,
      'event_id', v_existing.id,
      'reference', v_existing.reference,
      'amount', v_existing.amount
    );
  end if;

  perform public.trc_coin_ensure_company_accounts(v_sponsor_id);
  v_code := 'company:' || v_sponsor_id::text || ':trc_coin';

  select coalesce(p.balance, 0) into v_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'platform:trc_coin:treasury'
  for update of a;
  if v_bal < v_amount then
    raise exception 'insufficient platform treasury for company funding';
  end if;

  v_ref := 'company-fund:' || v_sponsor_id::text || ':' || v_idem;
  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', 'company_fund:' || v_idem,
    'actor_user_id', v_uid,
    'reason', 'company_treasury_admin_fund',
    'metadata', jsonb_build_object(
      'sponsor_id', v_sponsor_id,
      'note', v_note,
      'funding_route', 'platform_treasury_admin'
    ),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:treasury', 'amount', -v_amount, 'reason', 'company_fund_debit'),
      jsonb_build_object('account_code', v_code, 'amount', v_amount, 'reason', 'company_fund_credit')
    )
  ));

  v_txn_id := (v_txn->>'transaction_id')::uuid;
  if v_txn_id is null then
    select id into v_txn_id from public.trc_coin_transactions where reference = v_ref limit 1;
  end if;

  insert into public.trc_company_treasury_events (
    sponsor_id, event_type, amount, actor_user_id, ledger_transaction_id,
    reference, idempotency_key, metadata
  ) values (
    v_sponsor_id, 'admin_fund', v_amount, v_uid, v_txn_id,
    v_ref, v_idem,
    jsonb_build_object('note', v_note)
  );

  return jsonb_build_object(
    'ok', true,
    'sponsor_id', v_sponsor_id,
    'amount', v_amount,
    'treasury_code', v_code,
    'reference', v_ref,
    'idempotent', false
  );
end;
$$;

revoke all on function public.trc_company_treasury_admin_fund(jsonb) from public, anon;
grant execute on function public.trc_company_treasury_admin_fund(jsonb) to authenticated;

create or replace function public.trc_company_treasury_balance(p_sponsor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_bal numeric(24,4) := 0;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if not (
    private.is_staff() or private.is_platform_owner()
    or exists (
      select 1 from public.trc_sponsor_operators o
      where o.sponsor_id = p_sponsor_id and o.user_id = auth.uid()
    )
  ) then
    raise exception 'not authorised to view company treasury';
  end if;

  perform public.trc_coin_ensure_company_accounts(p_sponsor_id);
  v_code := 'company:' || p_sponsor_id::text || ':trc_coin';
  select coalesce(p.balance, 0) into v_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = v_code;

  return jsonb_build_object(
    'sponsor_id', p_sponsor_id,
    'treasury_code', v_code,
    'balance', coalesce(v_bal, 0)
  );
end;
$$;

revoke all on function public.trc_company_treasury_balance(uuid) from public, anon;
grant execute on function public.trc_company_treasury_balance(uuid) to authenticated;

-- Ensure existing sponsors get treasury accounts
do $$
declare
  r record;
begin
  for r in select id from public.trc_sponsors loop
    perform public.trc_coin_ensure_company_accounts(r.id);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Raffle company sponsorship debits company treasury (not personal wallet)
-- ---------------------------------------------------------------------------
create or replace function public.trc_raffle_sponsor_contribute(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_draw_id uuid := (p_payload->>'raffle_draw_id')::uuid;
  v_amount numeric(24,4) := round((p_payload->>'amount')::numeric, 4);
  v_idem text := nullif(trim(p_payload->>'idempotency_key'), '');
  v_sponsor_id uuid := nullif(p_payload->>'sponsor_id', '')::uuid;
  v_sponsor_profile uuid := nullif(p_payload->>'sponsor_profile_id', '')::uuid;
  v_funded_by_requested uuid := nullif(p_payload->>'funded_by_user_id', '')::uuid;
  v_funded_by uuid;
  v_role text;
  v_is_destiny boolean := false;
  v_perm text;
  v_bal numeric(24,4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_id uuid;
  v_draw public.trc_raffle_draws%rowtype;
  v_existing public.trc_raffle_sponsorships%rowtype;
  v_pools jsonb;
  v_company_code text;
  v_use_company boolean := false;
  v_can_spend boolean := false;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_idem is null then raise exception 'idempotency key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'amount required'; end if;
  if v_sponsor_id is null and v_sponsor_profile is null then
    raise exception 'sponsor identity required';
  end if;

  select * into v_existing from public.trc_raffle_sponsorships where idempotency_key = v_idem;
  if found then
    return jsonb_build_object(
      'sponsorship_id', v_existing.id,
      'reference', v_existing.reference,
      'amount', v_existing.amount,
      'permission_used', v_existing.permission_used,
      'idempotent', true
    );
  end if;

  select * into v_draw from public.trc_raffle_draws where id = v_draw_id for update;
  if not found then raise exception 'draw not found'; end if;

  if v_draw.status in ('settled', 'cancelled_refunded', 'drawn', 'closed') then
    raise exception 'sponsorship not allowed for draw status %', v_draw.status;
  end if;
  if v_draw.sales_close_at is not null and now() >= v_draw.sales_close_at then
    raise exception 'sponsorship window closed';
  end if;
  if v_draw.status not in ('draft', 'scheduled', 'open') then
    raise exception 'sponsorship not allowed for draw status %', v_draw.status;
  end if;

  select role, coalesce(is_destiny_helper, false)
    into v_role, v_is_destiny
  from public.profiles where id = v_uid;

  if v_role = 'moderator' then
    raise exception 'ordinary moderators cannot post sponsorships';
  end if;

  v_funded_by := v_uid;

  if v_role = 'gifter'
     and (v_sponsor_profile = v_uid or (v_sponsor_profile is null and v_sponsor_id is null)) then
    v_perm := 'sponsor_own';
    v_sponsor_profile := coalesce(v_sponsor_profile, v_uid);
  elsif v_is_destiny
     and (v_sponsor_profile = v_uid or v_sponsor_profile is null) then
    v_perm := 'sponsor_own';
    v_sponsor_profile := coalesce(v_sponsor_profile, v_uid);
  elsif v_role in ('mumcy_imisi', 'chief_moderator', 'gifter') or v_is_destiny then
    v_perm := 'post_for_sponsor';
    if v_role = 'mumcy_imisi' and v_sponsor_profile = v_uid then
      raise exception 'platform host cannot sponsor as themselves';
    end if;
    if not (
      v_role = 'mumcy_imisi'
      or exists (
        select 1 from public.trc_raffle_sponsor_permissions p
        where p.actor_user_id = v_uid
          and p.permission = 'post_for_sponsor'
          and p.revoked_at is null
          and (p.scope = 'global' or p.raffle_draw_id = v_draw_id)
      )
    ) then
      if v_role is distinct from 'mumcy_imisi' then
        raise exception 'intermediary sponsorship permission not granted';
      end if;
    end if;
    if v_sponsor_profile is not null then
      v_funded_by := v_sponsor_profile;
    elsif v_sponsor_id is not null then
      v_use_company := true;
      select coalesce(can_spend_treasury, role = 'owner') into v_can_spend
      from public.trc_sponsor_operators
      where sponsor_id = v_sponsor_id and user_id = v_uid;
      if not found and v_role is distinct from 'mumcy_imisi' then
        raise exception 'not an authorised company operator';
      end if;
      if v_role is distinct from 'mumcy_imisi' and not coalesce(v_can_spend, false) then
        raise exception 'operator lacks company treasury spend authority';
      end if;
      -- Actor remains the operator for audit; funds come from company account
      v_funded_by := v_uid;
      perform public.trc_coin_ensure_company_accounts(v_sponsor_id);
      v_company_code := 'company:' || v_sponsor_id::text || ':trc_coin';
    end if;
    if v_funded_by_requested is not null and not v_use_company
       and v_funded_by_requested is distinct from v_funded_by then
      raise exception 'funded_by_user_id does not match authorised sponsor funding wallet';
    end if;
  else
    raise exception 'not authorised to sponsor';
  end if;

  if v_perm = 'sponsor_own' and v_funded_by_requested is not null and v_funded_by_requested is distinct from v_uid then
    raise exception 'cannot debit another wallet without intermediary authorisation';
  end if;

  -- Personal sponsor must not attach an unrelated company id as funding source
  if v_perm = 'sponsor_own' and v_sponsor_id is not null then
    if not exists (
      select 1 from public.trc_sponsor_operators o
      where o.sponsor_id = v_sponsor_id and o.user_id = v_uid
    ) then
      raise exception 'company sponsor id not authorised for this personal contribution';
    end if;
    -- Personal path still debits personal Ordinary — company id is attribution only
    v_use_company := false;
  end if;

  if v_use_company then
    select coalesce(p.balance, 0) into v_bal
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = v_company_code
    for update of a;
    if v_bal < v_amount then
      raise exception 'insufficient company treasury for sponsorship';
    end if;
  else
    perform public.trc_coin_ensure_member_classifications(v_funded_by);
    select coalesce(p.balance, 0) into v_bal
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = 'user:' || v_funded_by::text || ':trc_coin'
    for update of a;
    if v_bal < v_amount then
      raise exception 'insufficient Ordinary TRC for sponsorship';
    end if;
  end if;

  v_ref := 'raffle-sponsor:' || v_draw_id::text || ':' || v_idem;
  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', 'raffle_sponsor:' || v_idem,
    'actor_user_id', v_funded_by,
    'reason', 'raffle_sponsorship',
    'metadata', jsonb_build_object(
      'submitted_by_user_id', v_uid,
      'permission_used', v_perm,
      'sponsor_id', v_sponsor_id,
      'sponsor_profile_id', v_sponsor_profile,
      'raffle_draw_id', v_draw_id,
      'funding_account', case when v_use_company then v_company_code else 'user:' || v_funded_by::text || ':trc_coin' end
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', case when v_use_company then v_company_code else 'user:' || v_funded_by::text || ':trc_coin' end,
        'amount', -v_amount, 'reason', 'raffle_sponsorship_debit'
      ),
      jsonb_build_object(
        'account_code', 'platform:trc_coin:raffle_pool',
        'amount', v_amount, 'reason', 'raffle_sponsorship_credit'
      )
    )
  ));

  if coalesce((v_txn->>'replayed')::boolean, false) then
    select * into v_existing from public.trc_raffle_sponsorships where idempotency_key = v_idem;
    if found then
      return jsonb_build_object(
        'sponsorship_id', v_existing.id, 'reference', v_existing.reference,
        'amount', v_existing.amount, 'permission_used', v_existing.permission_used,
        'idempotent', true
      );
    end if;
  end if;

  select id into v_txn_id from public.trc_coin_transactions where reference = v_ref limit 1;

  insert into public.trc_raffle_sponsorships (
    raffle_draw_id, sponsor_id, sponsor_profile_id, funded_by_user_id,
    submitted_by_user_id, permission_used, amount, public_anonymous,
    reference, idempotency_key, ledger_transaction_id
  ) values (
    v_draw_id, v_sponsor_id, v_sponsor_profile, v_funded_by,
    v_uid, v_perm, v_amount, coalesce((p_payload->>'public_anonymous')::boolean, false),
    v_ref, v_idem, v_txn_id
  )
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  if v_id is null then
    select * into v_existing from public.trc_raffle_sponsorships where idempotency_key = v_idem;
    return jsonb_build_object(
      'sponsorship_id', v_existing.id, 'reference', v_existing.reference,
      'amount', v_existing.amount, 'permission_used', v_existing.permission_used,
      'idempotent', true
    );
  end if;

  if v_use_company then
    insert into public.trc_company_treasury_events (
      sponsor_id, event_type, amount, actor_user_id, ledger_transaction_id,
      reference, idempotency_key, metadata
    ) values (
      v_sponsor_id, 'raffle_sponsorship', -v_amount, v_uid, v_txn_id,
      v_ref, 'treasury:' || v_idem,
      jsonb_build_object('raffle_draw_id', v_draw_id, 'sponsorship_id', v_id)
    )
    on conflict (idempotency_key) do nothing;
  end if;

  if v_draw.status = 'draft' and v_draw.fee_frozen_at is null then
    update public.trc_raffle_draws
    set sponsorship_pool = coalesce(sponsorship_pool, 0) + v_amount,
        gross_pool = coalesce(gross_pool, 0) + v_amount
    where id = v_draw_id;
    perform private.trc_raffle_refresh_provisional_pools(v_draw_id);
  else
    if v_draw.fee_frozen_at is null then
      perform private.trc_raffle_freeze_fee_internal(v_draw_id);
    end if;
    update public.trc_raffle_draws
    set sponsorship_pool = coalesce(sponsorship_pool, 0) + v_amount
    where id = v_draw_id;
    v_pools := private.trc_raffle_post_frozen_contribution(
      v_draw_id, v_amount, 'raffle_sponsor:' || v_idem, 'raffle_sponsorship_allocation'
    );
  end if;

  perform public.trc_raffle_recompute_lead_sponsors(v_draw_id);

  return jsonb_build_object(
    'sponsorship_id', v_id,
    'reference', v_ref,
    'amount', v_amount,
    'permission_used', v_perm,
    'idempotent', false,
    'pools', v_pools,
    'funding_account', case when v_use_company then v_company_code else 'user:' || v_funded_by::text || ':trc_coin' end
  );
end;
$$;

revoke all on function public.trc_raffle_sponsor_contribute(jsonb) from public, anon;
grant execute on function public.trc_raffle_sponsor_contribute(jsonb) to authenticated;

update public.trc_coin_finance_settings
set payment_mode = 'paused', paystack_enabled = false, korapay_enabled = false
where true;
