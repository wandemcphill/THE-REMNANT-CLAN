-- ============================================================================
-- TRC Phase 5: Central TRC Coin gifting with mandatory platform commission
-- Standard 30/70 → platform_fee / withdrawable_prize beneficiary
-- Hosted programme 30/30/40 when explicitly authorised
-- Debits Ordinary only. Idempotent. Audit retained for anonymous public gifts.
-- ============================================================================

create table if not exists public.trc_gift_programmes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  host_share_authorised boolean not null default false,
  platform_bps int not null default 3000 check (platform_bps >= 0 and platform_bps <= 10000),
  host_bps int not null default 0 check (host_bps >= 0 and host_bps <= 10000),
  beneficiary_bps int not null default 7000 check (beneficiary_bps >= 0 and beneficiary_bps <= 10000),
  host_page_type text,
  host_page_id uuid,
  box_event_id uuid references public.box_events(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (platform_bps + host_bps + beneficiary_bps = 10000),
  check (
    (host_share_authorised = false and host_bps = 0)
    or (host_share_authorised = true and host_bps > 0)
  )
);

insert into public.trc_gift_programmes (code, title, host_share_authorised, platform_bps, host_bps, beneficiary_bps)
values ('standard_member_gift', 'Standard member gift', false, 3000, 0, 7000)
on conflict (code) do nothing;

create table if not exists public.trc_gifts (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  idempotency_key text not null unique,
  sender_user_id uuid not null references public.profiles(id) on delete restrict,
  beneficiary_profile_id uuid not null references public.profiles(id) on delete restrict,
  posted_by_user_id uuid references public.profiles(id) on delete set null,
  host_user_id uuid references public.profiles(id) on delete set null,
  programme_id uuid references public.trc_gift_programmes(id) on delete set null,
  content_type text,
  content_id uuid,
  box_event_id uuid references public.box_events(id) on delete set null,
  box_application_id uuid references public.box_applications(id) on delete set null,
  host_page_type text,
  host_page_id uuid,
  gross_amount numeric(24,4) not null check (gross_amount > 0),
  platform_fee_amount numeric(24,4) not null,
  host_amount numeric(24,4) not null default 0,
  beneficiary_amount numeric(24,4) not null,
  platform_bps int not null,
  host_bps int not null default 0,
  beneficiary_bps int not null,
  public_anonymous boolean not null default false,
  ledger_transaction_id uuid references public.trc_coin_transactions(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_gifts_beneficiary on public.trc_gifts (beneficiary_profile_id, created_at desc);
create index if not exists idx_trc_gifts_sender on public.trc_gifts (sender_user_id, created_at desc);

alter table public.trc_gift_programmes enable row level security;
alter table public.trc_gifts enable row level security;

drop policy if exists trc_gift_programmes_select on public.trc_gift_programmes;
create policy trc_gift_programmes_select on public.trc_gift_programmes
  for select to authenticated using (true);

drop policy if exists trc_gifts_select on public.trc_gifts;
create policy trc_gifts_select on public.trc_gifts
  for select to authenticated
  using (
    sender_user_id = auth.uid()
    or beneficiary_profile_id = auth.uid()
    or host_user_id = auth.uid()
    or private.is_staff()
  );

grant select on public.trc_gift_programmes to authenticated;
grant select on public.trc_gifts to authenticated;
grant all on public.trc_gift_programmes to service_role;
grant all on public.trc_gifts to service_role;

create or replace function public.trc_send_gift(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_amount numeric(24,4) := round((p_payload->>'amount')::numeric, 4);
  v_beneficiary uuid := (p_payload->>'beneficiary_profile_id')::uuid;
  v_posted_by uuid := coalesce((p_payload->>'posted_by_user_id')::uuid, v_uid);
  v_idem text := nullif(trim(p_payload->>'idempotency_key'), '');
  v_programme_code text := coalesce(nullif(p_payload->>'programme_code', ''), 'standard_member_gift');
  v_prog public.trc_gift_programmes%rowtype;
  v_host uuid := (p_payload->>'host_user_id')::uuid;
  v_anon boolean := coalesce((p_payload->>'public_anonymous')::boolean, false);
  v_ordinary_bal numeric(24,4);
  v_platform_amt numeric(24,4);
  v_host_amt numeric(24,4) := 0;
  v_ben_amt numeric(24,4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_gift_id uuid;
  v_existing public.trc_gifts%rowtype;
  v_postings jsonb;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_idem is null or length(v_idem) < 8 then raise exception 'idempotency key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'gift amount must be positive'; end if;
  if v_beneficiary is null then raise exception 'beneficiary required'; end if;
  if v_beneficiary = v_uid then raise exception 'cannot gift yourself'; end if;

  select * into v_existing from public.trc_gifts where idempotency_key = v_idem;
  if found then
    return jsonb_build_object('gift_id', v_existing.id, 'idempotent', true, 'reference', v_existing.reference);
  end if;

  select * into v_prog from public.trc_gift_programmes
  where code = v_programme_code and is_active
  limit 1;
  if not found then raise exception 'gift programme not found'; end if;

  if v_prog.host_share_authorised then
    if v_host is null then raise exception 'host required for hosted programme split'; end if;
  else
    v_host := null;
  end if;

  perform public.trc_coin_ensure_member_classifications(v_uid);
  perform public.trc_coin_ensure_member_classifications(v_beneficiary);
  if v_host is not null then
    perform public.trc_coin_ensure_member_classifications(v_host);
  end if;

  select coalesce(p.balance, 0) into v_ordinary_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin'
  for update of a;

  if v_ordinary_bal < v_amount then
    raise exception 'insufficient Ordinary TRC Coin (Promotional and Withdrawable Prize cannot fund gifts)';
  end if;

  v_platform_amt := round(v_amount * v_prog.platform_bps / 10000.0, 4);
  if v_prog.host_share_authorised then
    v_host_amt := round(v_amount * v_prog.host_bps / 10000.0, 4);
  end if;
  v_ben_amt := v_amount - v_platform_amt - v_host_amt;
  if v_ben_amt < 0 then raise exception 'invalid gift split'; end if;

  v_ref := 'gift:' || v_uid::text || ':' || v_idem;
  v_postings := jsonb_build_array(
    jsonb_build_object(
      'account_code', 'user:' || v_uid::text || ':trc_coin',
      'amount', -v_amount,
      'reason', 'gift_debit'
    ),
    jsonb_build_object(
      'account_code', 'platform:trc_coin:fee',
      'amount', v_platform_amt,
      'reason', 'gift_platform_fee'
    ),
    jsonb_build_object(
      'account_code', 'user:' || v_beneficiary::text || ':trc_coin:withdrawable_prize',
      'amount', v_ben_amt,
      'reason', 'gift_beneficiary'
    )
  );

  if v_host is not null and v_host_amt > 0 then
    v_postings := v_postings || jsonb_build_array(
      jsonb_build_object(
        'account_code', 'user:' || v_host::text || ':trc_coin:withdrawable_prize',
        'amount', v_host_amt,
        'reason', 'gift_host'
      )
    );
  end if;

  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', 'gift:' || v_idem,
    'actor_user_id', v_uid,
    'reason', 'trc_gift',
    'metadata', jsonb_build_object(
      'beneficiary_profile_id', v_beneficiary,
      'posted_by_user_id', v_posted_by,
      'host_user_id', v_host,
      'programme_code', v_prog.code,
      'public_anonymous', v_anon,
      'box_event_id', p_payload->>'box_event_id',
      'box_application_id', p_payload->>'box_application_id',
      'content_type', p_payload->>'content_type',
      'content_id', p_payload->>'content_id',
      'host_page_type', p_payload->>'host_page_type',
      'host_page_id', p_payload->>'host_page_id'
    ),
    'postings', v_postings
  ));

  v_txn_id := (v_txn->>'transaction_id')::uuid;
  if v_txn_id is null then
    select id into v_txn_id from public.trc_coin_transactions where reference = v_ref limit 1;
  end if;

  insert into public.trc_gifts (
    reference, idempotency_key, sender_user_id, beneficiary_profile_id,
    posted_by_user_id, host_user_id, programme_id, content_type, content_id,
    box_event_id, box_application_id, host_page_type, host_page_id,
    gross_amount, platform_fee_amount, host_amount, beneficiary_amount,
    platform_bps, host_bps, beneficiary_bps, public_anonymous, ledger_transaction_id
  ) values (
    v_ref, v_idem, v_uid, v_beneficiary,
    v_posted_by, v_host, v_prog.id,
    nullif(p_payload->>'content_type', ''),
    nullif(p_payload->>'content_id', '')::uuid,
    nullif(p_payload->>'box_event_id', '')::uuid,
    nullif(p_payload->>'box_application_id', '')::uuid,
    nullif(p_payload->>'host_page_type', ''),
    nullif(p_payload->>'host_page_id', '')::uuid,
    v_amount, v_platform_amt, v_host_amt, v_ben_amt,
    v_prog.platform_bps, v_prog.host_bps, v_prog.beneficiary_bps,
    v_anon, v_txn_id
  )
  on conflict (idempotency_key) do nothing
  returning id into v_gift_id;

  if v_gift_id is null then
    select id into v_gift_id from public.trc_gifts where idempotency_key = v_idem;
  end if;

  -- Support attribution for Box Game entries (TRC source only)
  if nullif(p_payload->>'box_application_id', '') is not null then
    insert into public.box_support_events (
      event_id, application_id, source, coin_units, ledger_transaction_id, actor_user_id, metadata
    )
    select
      a.event_id, a.id, 'trc_gift', v_amount, v_txn_id, v_uid,
      jsonb_build_object('gift_id', v_gift_id, 'beneficiary_amount', v_ben_amt)
    from public.box_applications a
    where a.id = (p_payload->>'box_application_id')::uuid;

    update public.box_applications
    set support_trc_coins = coalesce(support_trc_coins, 0) + v_amount
    where id = (p_payload->>'box_application_id')::uuid;
  end if;

  perform public.trc_notify(
    v_beneficiary,
    case when v_anon then null else v_uid end,
    'gift_received',
    'You received a TRC gift',
    case when v_anon then 'An anonymous member sent you a gift' else 'You received a TRC Coin gift' end,
    'trc_gifts',
    v_gift_id,
    jsonb_build_object(
      'gross_amount', v_amount,
      'beneficiary_amount', v_ben_amt,
      'public_anonymous', v_anon,
      'sender_user_id', v_uid
    ),
    'gift_notify:' || v_idem
  );

  return jsonb_build_object(
    'gift_id', v_gift_id,
    'reference', v_ref,
    'idempotent', false,
    'platform_fee_amount', v_platform_amt,
    'host_amount', v_host_amt,
    'beneficiary_amount', v_ben_amt,
    'ledger_transaction_id', v_txn_id
  );
end;
$$;

revoke all on function public.trc_send_gift(jsonb) from public, anon;
grant execute on function public.trc_send_gift(jsonb) to authenticated;

-- Seed hosted 30/30/40 programme template (inactive until bound to an event)
insert into public.trc_gift_programmes (
  code, title, host_share_authorised, platform_bps, host_bps, beneficiary_bps, is_active
) values (
  'hosted_box_or_help_template',
  'Hosted Box Game / Help programme (30/30/40)',
  true, 3000, 3000, 4000, false
)
on conflict (code) do nothing;
