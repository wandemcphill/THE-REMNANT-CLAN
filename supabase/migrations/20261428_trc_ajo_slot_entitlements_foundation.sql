-- =============================================================================
-- 20261428: TRC AJO SLOT IDENTITY + PAYOUT ENTITLEMENT FOUNDATION
--
-- Forward-only, additive migration. This deliberately does NOT remove the
-- legacy one-account-per-cycle constraints or change legacy RPC execution.
-- Those constraints are removed only in the later atomic RPC cutover migration.
--
-- Slot identity is ajo_room_members.id. A slot is a separate financial
-- position; owner identity remains account-scoped for KYC and wallet access.
-- =============================================================================

-- 1. Stable composite key for cycle-scoped slot references.
alter table public.ajo_room_members
  add constraint ajo_room_members_cycle_slot_key unique (cycle_id, id);

-- 2. Add exact slot references to legacy financial and flexibility records.
alter table public.ajo_seat_reservations add column slot_id uuid;
alter table public.ajo_contribution_obligations add column slot_id uuid;
alter table public.ajo_payout_rotations add column slot_id uuid;
alter table public.ajo_turn_swap_offers add column proposer_slot_id uuid;
alter table public.ajo_turn_swap_offers add column target_slot_id uuid;
alter table public.ajo_payout_share_offers add column proposer_slot_id uuid;
alter table public.ajo_payout_share_offers add column partner_slot_id uuid;
alter table public.ajo_deferral_requests add column requester_slot_id uuid;
alter table public.ajo_deferral_requests add column volunteer_slot_id uuid;
alter table public.ajo_rescue_seat_listings add column slot_id uuid;

-- Backfill historical identities through the old unique (cycle_id,user_id)
-- membership mapping. No historical member, allocation or ledger row is rewritten.
update public.ajo_seat_reservations r
set slot_id = m.id
from public.ajo_room_members m
where r.slot_id is null and m.cycle_id = r.cycle_id and m.user_id = r.user_id;

update public.ajo_contribution_obligations o
set slot_id = m.id
from public.ajo_room_members m
where o.slot_id is null and m.cycle_id = o.cycle_id and m.user_id = o.user_id;

update public.ajo_payout_rotations p
set slot_id = m.id
from public.ajo_room_members m
where p.slot_id is null and m.cycle_id = p.cycle_id and m.user_id = p.user_id;

update public.ajo_turn_swap_offers s
set proposer_slot_id = m.id
from public.ajo_room_members m
where s.proposer_slot_id is null and m.cycle_id = s.cycle_id and m.user_id = s.proposer_user_id;

update public.ajo_turn_swap_offers s
set target_slot_id = m.id
from public.ajo_room_members m
where s.target_slot_id is null and m.cycle_id = s.cycle_id and m.user_id = s.target_user_id;

update public.ajo_payout_share_offers s
set proposer_slot_id = m.id
from public.ajo_room_members m
where s.proposer_slot_id is null and m.cycle_id = s.cycle_id and m.user_id = s.proposer_user_id;

update public.ajo_payout_share_offers s
set partner_slot_id = m.id
from public.ajo_room_members m
where s.partner_slot_id is null and m.cycle_id = s.cycle_id and m.user_id = s.partner_user_id;

update public.ajo_deferral_requests d
set requester_slot_id = m.id
from public.ajo_room_members m
where d.requester_slot_id is null and m.cycle_id = d.cycle_id and m.user_id = d.requester_user_id;

update public.ajo_deferral_requests d
set volunteer_slot_id = m.id
from public.ajo_room_members m
where d.volunteer_slot_id is null and m.cycle_id = d.cycle_id and m.user_id = d.volunteer_user_id;

update public.ajo_rescue_seat_listings r
set slot_id = m.id
from public.ajo_room_members m
where r.slot_id is null and m.cycle_id = r.cycle_id and m.user_id = r.outgoing_user_id;

-- Fail closed if any legacy row cannot be mapped. Keep columns nullable for
-- old RPC compatibility until the slot-aware RPC cutover has been deployed.
do $$
begin
  if exists (select 1 from public.ajo_seat_reservations where slot_id is null) then
    raise exception 'Ajo slot migration: reservation rows without a legacy slot mapping';
  end if;
  if exists (select 1 from public.ajo_contribution_obligations where slot_id is null) then
    raise exception 'Ajo slot migration: obligation rows without a legacy slot mapping';
  end if;
  if exists (select 1 from public.ajo_payout_rotations where slot_id is null) then
    raise exception 'Ajo slot migration: rotation rows without a legacy slot mapping';
  end if;
  if exists (
    select 1 from public.ajo_turn_swap_offers
    where proposer_slot_id is null or target_slot_id is null
  ) then
    raise exception 'Ajo slot migration: swap offer rows without a legacy slot mapping';
  end if;
  if exists (
    select 1 from public.ajo_payout_share_offers
    where proposer_slot_id is null or partner_slot_id is null
  ) then
    raise exception 'Ajo slot migration: payout-share rows without a legacy slot mapping';
  end if;
  if exists (
    select 1 from public.ajo_deferral_requests
    where requester_slot_id is null
       or (volunteer_user_id is not null and volunteer_slot_id is null)
  ) then
    raise exception 'Ajo slot migration: deferral rows without a legacy slot mapping';
  end if;
  if exists (select 1 from public.ajo_rescue_seat_listings where slot_id is null) then
    raise exception 'Ajo slot migration: rescue rows without a legacy slot mapping';
  end if;
end;
$$;

-- Cycle-scoped foreign keys prevent a slot from another cycle being attached.
alter table public.ajo_seat_reservations
  add constraint ajo_reservations_cycle_slot_fk
  foreign key (cycle_id, slot_id)
  references public.ajo_room_members (cycle_id, id) not valid;
alter table public.ajo_seat_reservations validate constraint ajo_reservations_cycle_slot_fk;

alter table public.ajo_contribution_obligations
  add constraint ajo_obligations_cycle_slot_fk
  foreign key (cycle_id, slot_id)
  references public.ajo_room_members (cycle_id, id) not valid;
alter table public.ajo_contribution_obligations validate constraint ajo_obligations_cycle_slot_fk;

alter table public.ajo_payout_rotations
  add constraint ajo_rotations_cycle_slot_fk
  foreign key (cycle_id, slot_id)
  references public.ajo_room_members (cycle_id, id) not valid;
alter table public.ajo_payout_rotations validate constraint ajo_rotations_cycle_slot_fk;

alter table public.ajo_turn_swap_offers
  add constraint ajo_swap_proposer_cycle_slot_fk
  foreign key (cycle_id, proposer_slot_id)
  references public.ajo_room_members (cycle_id, id) not valid;
alter table public.ajo_turn_swap_offers validate constraint ajo_swap_proposer_cycle_slot_fk;
alter table public.ajo_turn_swap_offers
  add constraint ajo_swap_target_cycle_slot_fk
  foreign key (cycle_id, target_slot_id)
  references public.ajo_room_members (cycle_id, id) not valid;
alter table public.ajo_turn_swap_offers validate constraint ajo_swap_target_cycle_slot_fk;

alter table public.ajo_payout_share_offers
  add constraint ajo_share_proposer_cycle_slot_fk
  foreign key (cycle_id, proposer_slot_id)
  references public.ajo_room_members (cycle_id, id) not valid;
alter table public.ajo_payout_share_offers validate constraint ajo_share_proposer_cycle_slot_fk;
alter table public.ajo_payout_share_offers
  add constraint ajo_share_partner_cycle_slot_fk
  foreign key (cycle_id, partner_slot_id)
  references public.ajo_room_members (cycle_id, id) not valid;
alter table public.ajo_payout_share_offers validate constraint ajo_share_partner_cycle_slot_fk;

alter table public.ajo_deferral_requests
  add constraint ajo_deferral_requester_cycle_slot_fk
  foreign key (cycle_id, requester_slot_id)
  references public.ajo_room_members (cycle_id, id) not valid;
alter table public.ajo_deferral_requests validate constraint ajo_deferral_requester_cycle_slot_fk;
alter table public.ajo_deferral_requests
  add constraint ajo_deferral_volunteer_cycle_slot_fk
  foreign key (cycle_id, volunteer_slot_id)
  references public.ajo_room_members (cycle_id, id) not valid;
alter table public.ajo_deferral_requests validate constraint ajo_deferral_volunteer_cycle_slot_fk;

alter table public.ajo_rescue_seat_listings
  add constraint ajo_rescue_cycle_slot_fk
  foreign key (cycle_id, slot_id)
  references public.ajo_room_members (cycle_id, id) not valid;
alter table public.ajo_rescue_seat_listings validate constraint ajo_rescue_cycle_slot_fk;

create unique index if not exists uq_ajo_rotation_cycle_slot
  on public.ajo_payout_rotations (cycle_id, slot_id)
  where slot_id is not null;

-- 3. Slot-level payout entitlements. There is intentionally NO uniqueness on
-- effective turn or due date: several slots may mature together, even for one owner.
create table public.ajo_payout_entitlements (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  cycle_number integer not null check (cycle_number >= 1),
  slot_id uuid not null,
  original_turn integer not null check (original_turn >= 1),
  effective_turn integer not null check (effective_turn >= 1),
  original_owner_user_id uuid not null references public.profiles(id) on delete restrict,
  recipient_user_id uuid not null references public.profiles(id) on delete restrict,
  due_local_date date not null,
  due_at timestamptz not null,
  timezone text not null default 'Africa/Lagos' check (timezone = 'Africa/Lagos'),
  gross_amount_trc numeric(24,4) not null check (gross_amount_trc > 0),
  fee_rate numeric(7,6) not null check (fee_rate >= 0 and fee_rate < 1),
  fee_amount_trc numeric(24,4) not null check (fee_amount_trc >= 0),
  net_amount_trc numeric(24,4) not null check (
    net_amount_trc > 0 and gross_amount_trc = fee_amount_trc + net_amount_trc
  ),
  status text not null default 'SCHEDULED' check (
    status in ('SCHEDULED','HOLD_UNDERFUNDED','READY','RELEASED','CANCELLED')
  ),
  idempotency_key text not null unique,
  release_batch_id uuid,
  release_ledger_ref text,
  release_ledger_txn_id uuid references public.trc_coin_transactions(id) on delete restrict,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cycle_id, slot_id),
  foreign key (cycle_id, slot_id)
    references public.ajo_room_members (cycle_id, id) on delete restrict
);
create index on public.ajo_payout_entitlements (cycle_id, due_local_date, effective_turn);
create index on public.ajo_payout_entitlements (recipient_user_id, status, due_at);

create table public.ajo_payout_release_batches (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  due_local_date date not null,
  timezone text not null default 'Africa/Lagos' check (timezone = 'Africa/Lagos'),
  window_opens_at timestamptz not null,
  window_closes_at timestamptz not null,
  status text not null default 'PENDING' check (
    status in ('PENDING','PROCESSING','RELEASED','FAILED','MISSED_WINDOW','CANCELLED')
  ),
  idempotency_key text not null unique,
  claimed_at timestamptz,
  completed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  check (window_closes_at > window_opens_at),
  unique (cycle_id, due_local_date)
);
create index on public.ajo_payout_release_batches (status, window_opens_at, window_closes_at);

alter table public.ajo_payout_entitlements
  add constraint ajo_entitlement_release_batch_fk
  foreign key (release_batch_id)
  references public.ajo_payout_release_batches(id) on delete restrict;

create table public.ajo_payout_release_batch_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.ajo_payout_release_batches(id) on delete cascade,
  entitlement_id uuid not null references public.ajo_payout_entitlements(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (entitlement_id),
  unique (batch_id, entitlement_id)
);
create index on public.ajo_payout_release_batch_items (batch_id, created_at);

-- 4. Append-only, per-slot overlay proposal and consent history.
-- Existing swap/deferral/flex/rescue tables remain the operational records while
-- their RPCs are converted. These tables preserve exact slot scope and each owner's
-- individual decision; they do not silently rewrite the original rotation proof.
create table public.ajo_slot_overlay_events (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  event_type text not null check (
    event_type in ('TURN_SWAP','MULTIWAY_SWAP','PAYOUT_SHARE','DEFERRAL','RESCUE_TRANSFER')
  ),
  created_by_user_id uuid not null references public.profiles(id) on delete restrict,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now()
);
create index on public.ajo_slot_overlay_events (cycle_id, created_at);

create table public.ajo_slot_overlay_event_slots (
  event_id uuid not null references public.ajo_slot_overlay_events(id) on delete cascade,
  cycle_id uuid not null,
  slot_id uuid not null,
  owner_user_id uuid not null references public.profiles(id) on delete restrict,
  slot_role text not null check (slot_role in ('SOURCE','TARGET','REQUESTER','VOLUNTEER','INCOMING','OUTGOING','PARTICIPANT')),
  created_at timestamptz not null default now(),
  primary key (event_id, slot_id, slot_role),
  foreign key (cycle_id, slot_id)
    references public.ajo_room_members (cycle_id, id) on delete restrict
);
create index on public.ajo_slot_overlay_event_slots (cycle_id, slot_id);

create table public.ajo_slot_overlay_consents (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.ajo_slot_overlay_events(id) on delete restrict,
  cycle_id uuid not null,
  slot_id uuid not null,
  owner_user_id uuid not null references public.profiles(id) on delete restrict,
  decision text not null check (decision in ('ACCEPTED','DECLINED','REVOKED')),
  decision_number integer not null check (decision_number >= 1),
  idempotency_key text not null unique,
  reason text not null default '',
  decided_at timestamptz not null default now(),
  unique (event_id, slot_id, owner_user_id, decision_number),
  foreign key (cycle_id, slot_id)
    references public.ajo_room_members (cycle_id, id) on delete restrict
);
create index on public.ajo_slot_overlay_consents (event_id, slot_id, decided_at);

-- Append-only guarantees: proposals, participants and consent decisions are immutable.
create trigger trg_ajo_slot_overlay_events_immutable
  before update or delete on public.ajo_slot_overlay_events
  for each row execute function public.ajo_immutable_row_guard();
create trigger trg_ajo_slot_overlay_event_slots_immutable
  before update or delete on public.ajo_slot_overlay_event_slots
  for each row execute function public.ajo_immutable_row_guard();
create trigger trg_ajo_slot_overlay_consents_immutable
  before update or delete on public.ajo_slot_overlay_consents
  for each row execute function public.ajo_immutable_row_guard();

-- 5. Calendar due-date helper. Monthly dates are calculated from the original
-- anchor, not from the previous clamped month; all returned instants are Lagos midnight.
create or replace function private.ajo_lagos_calendar_due_at(
  p_anchor timestamptz,
  p_frequency text,
  p_custom_interval_days integer,
  p_period_number integer
)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  v_anchor_date date;
  v_due_date date;
  v_days integer;
begin
  if p_anchor is null or p_period_number is null or p_period_number < 0 then
    raise exception 'Invalid Ajo calendar schedule arguments';
  end if;

  v_anchor_date := (p_anchor at time zone 'Africa/Lagos')::date;

  case p_frequency
    when 'daily' then v_days := p_period_number;
    when 'weekly' then v_days := p_period_number * 7;
    when 'biweekly' then v_days := p_period_number * 14;
    when 'custom' then
      if p_custom_interval_days is null or p_custom_interval_days < 1 or p_custom_interval_days > 90 then
        raise exception 'Invalid Ajo custom interval';
      end if;
      v_days := p_period_number * p_custom_interval_days;
    when 'monthly' then
      v_due_date := (v_anchor_date + make_interval(months => p_period_number))::date;
    else
      raise exception 'Unsupported Ajo frequency: %', p_frequency;
  end case;

  if p_frequency <> 'monthly' then
    v_due_date := v_anchor_date + v_days;
  end if;

  return (v_due_date::timestamp at time zone 'Africa/Lagos');
end;
$$;

-- SECURITY DEFINER helper avoids granting authenticated users broad SELECT on
-- ajo_room_members merely to evaluate an entitlement policy.
create or replace function private.ajo_slot_visible_to(
  p_cycle_id uuid,
  p_slot_id uuid,
  p_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $slot_owner$
  select exists (
    select 1
    from public.ajo_room_members m
    where m.cycle_id = p_cycle_id
      and m.id = p_slot_id
      and m.user_id = p_user_id
  );
$slot_owner$;
revoke all on function private.ajo_slot_visible_to(uuid,uuid,uuid) from public, anon;
grant execute on function private.ajo_slot_visible_to(uuid,uuid,uuid) to authenticated, service_role;

-- 6. Strict RLS. Members can read only entitlements and overlays involving
-- their own cycle slots; all financial writes remain service-role RPC only.
alter table public.ajo_payout_entitlements enable row level security;
alter table public.ajo_payout_release_batches enable row level security;
alter table public.ajo_payout_release_batch_items enable row level security;
alter table public.ajo_slot_overlay_events enable row level security;
alter table public.ajo_slot_overlay_event_slots enable row level security;
alter table public.ajo_slot_overlay_consents enable row level security;

create policy ajo_entitlements_member_read on public.ajo_payout_entitlements
  for select to authenticated
  using (
    recipient_user_id = auth.uid()
    or original_owner_user_id = auth.uid()
    or private.ajo_slot_visible_to(
      ajo_payout_entitlements.cycle_id,
      ajo_payout_entitlements.slot_id,
      auth.uid()
    ) or private.is_staff()
  );

create policy ajo_release_batches_member_read on public.ajo_payout_release_batches
  for select to authenticated
  using (
    exists (
      select 1
      from public.ajo_payout_release_batch_items bi
      join public.ajo_payout_entitlements e on e.id = bi.entitlement_id
      where bi.batch_id = ajo_payout_release_batches.id
        and (e.recipient_user_id = auth.uid() or e.original_owner_user_id = auth.uid())
    )
    or exists (
      select 1
      from public.ajo_payout_release_batch_items bi
      join public.ajo_payout_entitlements e on e.id = bi.entitlement_id
      where bi.batch_id = ajo_payout_release_batches.id
        and private.ajo_slot_visible_to(e.cycle_id, e.slot_id, auth.uid())
    ) or private.is_staff()
  );

create policy ajo_release_batch_items_member_read on public.ajo_payout_release_batch_items
  for select to authenticated
  using (
    exists (
      select 1 from public.ajo_payout_entitlements e
      where e.id = ajo_payout_release_batch_items.entitlement_id
        and (e.recipient_user_id = auth.uid() or e.original_owner_user_id = auth.uid())
    )
    or exists (
      select 1
      from public.ajo_payout_entitlements e
      where e.id = ajo_payout_release_batch_items.entitlement_id
        and private.ajo_slot_visible_to(e.cycle_id, e.slot_id, auth.uid())
    ) or private.is_staff()
  );

create policy ajo_overlay_events_member_read on public.ajo_slot_overlay_events
  for select to authenticated
  using (
    exists (
      select 1
      from public.ajo_slot_overlay_event_slots es
      where es.event_id = ajo_slot_overlay_events.id
        and (es.owner_user_id = auth.uid()
          or private.ajo_slot_visible_to(es.cycle_id, es.slot_id, auth.uid()))
    ) or private.is_staff()
  );

create policy ajo_overlay_slots_member_read on public.ajo_slot_overlay_event_slots
  for select to authenticated
  using (
    owner_user_id = auth.uid()
    or private.ajo_slot_visible_to(
      ajo_slot_overlay_event_slots.cycle_id,
      ajo_slot_overlay_event_slots.slot_id,
      auth.uid()
    ) or private.is_staff()
  );

create policy ajo_overlay_consents_member_read on public.ajo_slot_overlay_consents
  for select to authenticated
  using (
    owner_user_id = auth.uid() or private.is_staff()
  );

revoke all on public.ajo_payout_entitlements, public.ajo_payout_release_batches,
  public.ajo_payout_release_batch_items, public.ajo_slot_overlay_events,
  public.ajo_slot_overlay_event_slots, public.ajo_slot_overlay_consents
  from anon, authenticated;
grant select on public.ajo_payout_entitlements, public.ajo_payout_release_batches,
  public.ajo_payout_release_batch_items, public.ajo_slot_overlay_events,
  public.ajo_slot_overlay_event_slots, public.ajo_slot_overlay_consents
  to authenticated;
grant all on public.ajo_payout_entitlements, public.ajo_payout_release_batches,
  public.ajo_payout_release_batch_items, public.ajo_slot_overlay_events,
  public.ajo_slot_overlay_event_slots, public.ajo_slot_overlay_consents
  to service_role;

revoke all on function private.ajo_lagos_calendar_due_at(timestamptz,text,integer,integer) from public, anon, authenticated;
grant execute on function private.ajo_lagos_calendar_due_at(timestamptz,text,integer,integer) to service_role;

comment on table public.ajo_payout_entitlements is
  'One independently idempotent payout entitlement per Ajo slot. Multiple slots may share an effective turn and Lagos due date.';
comment on table public.ajo_payout_release_batches is
  'Idempotent payout release batch for one cycle and Africa/Lagos due date; each slot entitlement remains independently reconciled.';
comment on table public.ajo_slot_overlay_events is
  'Append-only proposals for consent-based slot swaps, payout sharing, deferrals and rescue transfers; original rotation proof remains immutable.';
