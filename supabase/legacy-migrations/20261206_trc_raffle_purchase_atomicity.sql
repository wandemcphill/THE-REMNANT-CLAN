-- Phase 8 P0: atomic raffle ticket purchases with true idempotency
-- Target: jjpuqygbteoqeutgvuab only. Forward-only; does not edit 20261205_*.

create table if not exists public.trc_raffle_purchases (
  id uuid primary key default gen_random_uuid(),
  draw_id uuid not null references public.trc_raffle_draws(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  idempotency_key text not null,
  ticket_count integer not null check (ticket_count between 1 and 10),
  ticket_price numeric(24, 4) not null,
  total_amount numeric(24, 4) not null,
  fee_amount numeric(24, 4) not null,
  prize_amount numeric(24, 4) not null,
  entry_txn_id uuid references public.trc_coin_transactions(id),
  alloc_txn_id uuid references public.trc_coin_transactions(id),
  created_at timestamptz not null default now(),
  unique (idempotency_key)
);

create index if not exists trc_raffle_purchases_draw_user_idx
  on public.trc_raffle_purchases (draw_id, user_id);

alter table public.trc_raffle_purchases enable row level security;

drop policy if exists trc_raffle_purchases_select on public.trc_raffle_purchases;
create policy trc_raffle_purchases_select on public.trc_raffle_purchases
  for select to authenticated
  using (user_id = auth.uid() or private.is_platform_owner());

revoke all on table public.trc_raffle_purchases from anon;
grant select on table public.trc_raffle_purchases to authenticated;
grant all on table public.trc_raffle_purchases to service_role;

-- Tickets only via SECURITY DEFINER buy path
revoke insert, update, delete on table public.trc_raffle_tickets from anon, authenticated;
grant select on table public.trc_raffle_tickets to authenticated;
grant all on table public.trc_raffle_tickets to service_role;

create or replace function public.trc_raffle_buy_tickets(
  p_draw_id uuid,
  p_ticket_count integer,
  p_consent boolean,
  p_age_attested_18 boolean,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws;
  v_existing int;
  v_accounts jsonb;
  v_total numeric(24, 4);
  v_fee numeric(24, 4);
  v_prize numeric(24, 4);
  v_entry jsonb;
  v_alloc jsonb;
  v_purchase public.trc_raffle_purchases;
  v_ticket_id uuid;
  i int;
  v_next int;
  v_ticket_ids uuid[] := '{}';
  v_key text := nullif(trim(p_idempotency_key), '');
  v_lock_key bigint;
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

  -- Serialize same-key concurrent submits before any money work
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
      'debited', v_purchase.total_amount
    );
  end if;

  select * into v_draw
  from public.trc_raffle_draws
  where id = p_draw_id
  for update;

  if not found then
    raise exception 'draw not found';
  end if;
  if v_draw.status not in ('scheduled', 'open') then
    raise exception 'draw not open for sales';
  end if;
  if v_draw.sales_close_at is not null and now() >= v_draw.sales_close_at then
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
  end if;

  v_total := p_ticket_count * v_draw.ticket_price;
  v_fee := round(v_total * 0.10, 4);
  v_prize := v_total - v_fee;
  v_accounts := public.trc_coin_ensure_user_accounts(auth.uid(), false);

  perform set_config('trc.finance_rpc', '1', true);

  v_entry := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key,
    'reference', 'RAFFLE-' || substr(md5(v_key), 1, 16),
    'reason', 'raffle_entry',
    'source_tag', 'raffle_entry',
    'actor_user_id', auth.uid(),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_accounts->>'wallet_code', 'amount', -v_total),
      jsonb_build_object('account_code', 'platform:trc_coin:raffle_pool', 'amount', v_total)
    )
  ));

  if coalesce((v_entry->>'replayed')::boolean, false) then
    -- Same key already posted but purchase missing: refuse ticket mint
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
      p_draw_id,
      auth.uid(),
      v_next + i,
      (v_entry->>'transaction_id')::uuid,
      now(),
      true
    )
    returning id into v_ticket_id;
    v_ticket_ids := array_append(v_ticket_ids, v_ticket_id);
  end loop;

  insert into public.trc_raffle_purchases (
    draw_id, user_id, idempotency_key, ticket_count, ticket_price,
    total_amount, fee_amount, prize_amount, entry_txn_id, alloc_txn_id
  ) values (
    p_draw_id,
    auth.uid(),
    v_key,
    p_ticket_count,
    v_draw.ticket_price,
    v_total,
    v_fee,
    v_prize,
    (v_entry->>'transaction_id')::uuid,
    (v_alloc->>'transaction_id')::uuid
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
    'ticket_ids', to_jsonb(v_ticket_ids)
  );
end;
$$;

revoke all on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text)
  from public, anon;
grant execute on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text)
  to authenticated, service_role;
