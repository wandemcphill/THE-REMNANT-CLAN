-- Phase 8 P1: high-value treasury approvals + raffle weekly templates/instances

create table if not exists public.trc_coin_treasury_pending_approvals (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references public.profiles(id) on delete restrict,
  to_user_id uuid not null references public.profiles(id) on delete restrict,
  amount numeric(24, 4) not null check (amount > 0),
  reason text not null,
  as_trader boolean not null default false,
  idempotency_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by uuid references public.profiles(id) on delete set null,
  decision_note text,
  transfer_txn_id uuid references public.trc_coin_transactions(id),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

alter table public.trc_coin_treasury_pending_approvals enable row level security;

drop policy if exists trc_treasury_pending_select on public.trc_coin_treasury_pending_approvals;
create policy trc_treasury_pending_select on public.trc_coin_treasury_pending_approvals
  for select to authenticated
  using (requested_by = auth.uid() or private.is_platform_owner());

revoke insert, update, delete on table public.trc_coin_treasury_pending_approvals from anon, authenticated;
grant select on table public.trc_coin_treasury_pending_approvals to authenticated;
grant all on table public.trc_coin_treasury_pending_approvals to service_role;

create or replace function public.trc_coin_request_high_value_transfer(
  p_to_user_id uuid,
  p_amount numeric,
  p_reason text,
  p_idempotency_key text,
  p_as_trader boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_perm public.trc_coin_treasury_permissions;
  v_amount numeric(24, 4) := p_amount;
  v_row public.trc_coin_treasury_pending_approvals;
  v_key text := nullif(trim(p_idempotency_key), '');
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if v_key is null then raise exception 'idempotency_key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'amount must be positive'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'reason required'; end if;

  if private.is_platform_owner() then
    -- Owner can transfer directly; no pending queue needed
    return public.trc_coin_treasury_transfer(
      p_to_user_id, v_amount, p_reason, v_key, p_as_trader
    ) || jsonb_build_object('queued', false);
  end if;

  v_perm := private.trc_coin_active_treasury_perm(auth.uid());
  if v_perm.id is null or not v_perm.can_transfer then
    raise exception 'treasury transfer permission denied';
  end if;
  if v_perm.approval_threshold is null or v_amount < v_perm.approval_threshold then
    return public.trc_coin_treasury_transfer(
      p_to_user_id, v_amount, p_reason, v_key, p_as_trader
    ) || jsonb_build_object('queued', false);
  end if;

  select * into v_row from public.trc_coin_treasury_pending_approvals where idempotency_key = v_key;
  if found then
    return jsonb_build_object('queued', true, 'replayed', true, 'id', v_row.id, 'status', v_row.status);
  end if;

  if p_as_trader and not exists (
    select 1 from public.trc_trader_profiles tp
    where tp.user_id = p_to_user_id and tp.status = 'approved'
  ) then
    raise exception 'recipient is not an approved trader';
  end if;

  insert into public.trc_coin_treasury_pending_approvals (
    requested_by, to_user_id, amount, reason, as_trader, idempotency_key
  ) values (
    auth.uid(), p_to_user_id, v_amount, p_reason, coalesce(p_as_trader, false), v_key
  )
  returning * into v_row;

  return jsonb_build_object('queued', true, 'replayed', false, 'id', v_row.id, 'status', v_row.status);
end;
$$;

revoke all on function public.trc_coin_request_high_value_transfer(uuid, numeric, text, text, boolean)
  from public, anon;
grant execute on function public.trc_coin_request_high_value_transfer(uuid, numeric, text, text, boolean)
  to authenticated, service_role;

create or replace function public.trc_coin_decide_high_value_transfer(
  p_id uuid,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_coin_treasury_pending_approvals;
  v_result jsonb;
begin
  if not private.is_platform_owner() then
    raise exception 'only platform owner can decide high-value transfers';
  end if;

  select * into v_row
  from public.trc_coin_treasury_pending_approvals
  where id = p_id
  for update;

  if not found then raise exception 'pending transfer not found'; end if;
  if v_row.status <> 'pending' then
    return jsonb_build_object('ok', true, 'replayed', true, 'status', v_row.status);
  end if;

  if p_decision = 'reject' then
    update public.trc_coin_treasury_pending_approvals
    set status = 'rejected',
        decided_by = auth.uid(),
        decision_note = p_note,
        decided_at = now()
    where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'rejected');
  end if;

  if p_decision <> 'approve' then
    raise exception 'decision must be approve or reject';
  end if;

  v_result := public.trc_coin_treasury_transfer(
    v_row.to_user_id,
    v_row.amount,
    v_row.reason,
    v_row.idempotency_key || ':approved',
    v_row.as_trader
  );

  update public.trc_coin_treasury_pending_approvals
  set status = 'approved',
      decided_by = auth.uid(),
      decision_note = p_note,
      decided_at = now(),
      transfer_txn_id = (v_result->>'transaction_id')::uuid
  where id = p_id;

  return jsonb_build_object('ok', true, 'status', 'approved', 'transfer', v_result);
end;
$$;

revoke all on function public.trc_coin_decide_high_value_transfer(uuid, text, text)
  from public, anon;
grant execute on function public.trc_coin_decide_high_value_transfer(uuid, text, text)
  to authenticated, service_role;

-- Recurring raffle templates (weekday config) + draw instances
create table if not exists public.trc_raffle_templates (
  weekday integer primary key check (weekday between 1 and 7),
  ticket_price numeric(24, 4) not null check (ticket_price > 0),
  winner_count integer not null check (winner_count >= 1),
  draw_time_local time not null default '20:00',
  timezone text not null default 'Africa/Lagos',
  distribution text not null default 'equal' check (distribution in ('equal', 'ranked')),
  ranked_splits jsonb,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.trc_raffle_templates (weekday, ticket_price, winner_count, draw_time_local)
values
  (1, 100, 1, '20:00'),
  (2, 500, 1, '20:00'),
  (3, 700, 1, '20:00'),
  (4, 1000, 1, '20:00'),
  (5, 3000, 1, '20:00'),
  (6, 5000, 1, '20:00'),
  (7, 10000, 1, '20:00')
on conflict (weekday) do nothing;

create table if not exists public.trc_raffle_draw_instances (
  id uuid primary key default gen_random_uuid(),
  template_weekday integer not null references public.trc_raffle_templates(weekday),
  draw_id uuid not null unique references public.trc_raffle_draws(id) on delete restrict,
  local_draw_date date not null,
  unique (template_weekday, local_draw_date)
);

alter table public.trc_raffle_templates enable row level security;
alter table public.trc_raffle_draw_instances enable row level security;

drop policy if exists trc_raffle_templates_select on public.trc_raffle_templates;
create policy trc_raffle_templates_select on public.trc_raffle_templates
  for select to authenticated using (true);

drop policy if exists trc_raffle_instances_select on public.trc_raffle_draw_instances;
create policy trc_raffle_instances_select on public.trc_raffle_draw_instances
  for select to authenticated using (true);

revoke insert, update, delete on table public.trc_raffle_templates from anon, authenticated;
revoke insert, update, delete on table public.trc_raffle_draw_instances from anon, authenticated;
grant select on table public.trc_raffle_templates to authenticated;
grant select on table public.trc_raffle_draw_instances to authenticated;
grant all on table public.trc_raffle_templates to service_role;
grant all on table public.trc_raffle_draw_instances to service_role;

create or replace function public.trc_raffle_generate_weekly_instances(p_from_date date default null, p_days integer default 14)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from date := coalesce(p_from_date, (now() at time zone 'Africa/Lagos')::date);
  v_days int := least(greatest(coalesce(p_days, 14), 1), 60);
  v_day date;
  v_wd int;
  v_tpl public.trc_raffle_templates;
  v_draw_at timestamptz;
  v_close_at timestamptz;
  v_draw_id uuid;
  v_created int := 0;
  v_skipped int := 0;
  i int;
begin
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'owner or service role required';
  end if;

  for i in 0..v_days - 1 loop
    v_day := v_from + i;
    -- ISO: Mon=1 .. Sun=7
    v_wd := extract(isodow from v_day)::int;
    select * into v_tpl from public.trc_raffle_templates where weekday = v_wd and active;
    if not found then
      continue;
    end if;

    if exists (
      select 1 from public.trc_raffle_draw_instances
      where template_weekday = v_wd and local_draw_date = v_day
    ) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    v_draw_at := (
      (v_day::text || ' ' || v_tpl.draw_time_local::text)::timestamp
      at time zone v_tpl.timezone
    );
    v_close_at := v_draw_at - interval '1 hour';

    insert into public.trc_raffle_draws (
      weekday, ticket_price, winner_count, draw_time_local, timezone, distribution,
      status, sales_close_at, draw_at, ranked_splits
    ) values (
      v_wd, v_tpl.ticket_price, v_tpl.winner_count, v_tpl.draw_time_local, v_tpl.timezone,
      v_tpl.distribution, 'scheduled', v_close_at, v_draw_at, v_tpl.ranked_splits
    )
    returning id into v_draw_id;

    insert into public.trc_raffle_draw_instances (template_weekday, draw_id, local_draw_date)
    values (v_wd, v_draw_id, v_day);

    v_created := v_created + 1;
  end loop;

  return jsonb_build_object('created', v_created, 'skipped', v_skipped, 'from', v_from, 'days', v_days);
end;
$$;

revoke all on function public.trc_raffle_generate_weekly_instances(date, integer) from public, anon;
grant execute on function public.trc_raffle_generate_weekly_instances(date, integer)
  to authenticated, service_role;
