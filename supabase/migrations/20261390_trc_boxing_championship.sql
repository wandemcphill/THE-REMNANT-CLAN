-- TRC Boxing Championship: Fighters (max 3), Training, Technique Slots,
-- Server-Authoritative Shop (Ordinary Spendable TRC Coin Only), Match Records,
-- and Tournament Registration Snapshot Infrastructure.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Platform Control Settings & Audit Trail
-- ---------------------------------------------------------------------------

create table if not exists public.trc_bx_settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default true,
  shop_live_purchasing_enabled boolean not null default false,
  prices_enabled boolean not null default false,
  tournaments_enabled boolean not null default true,
  paid_tournaments_enabled boolean not null default false,
  online_pvp_enabled boolean not null default false,
  training_credit_price_trc numeric(14, 4) not null default 5.0 check (training_credit_price_trc >= 0),
  third_slot_unlock_price_trc numeric(14, 4) not null default 40.0 check (third_slot_unlock_price_trc >= 0),
  rules_version text not null default 'trc-boxing-v1.0',
  pricing_version integer not null default 1 check (pricing_version >= 1),
  updated_by uuid null references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.trc_bx_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.trc_bx_settings_audit (
  id bigint generated always as identity primary key,
  changed_by uuid null,
  changed_at timestamptz not null default now(),
  pricing_version integer not null,
  before_state jsonb null,
  after_state jsonb not null
);

create or replace function public.trc_bx_settings_audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trc_bx_settings_audit (changed_by, pricing_version, before_state, after_state)
  values (new.updated_by, new.pricing_version, to_jsonb(old), to_jsonb(new));
  return new;
end;
$$;

drop trigger if exists trg_trc_bx_settings_audit on public.trc_bx_settings;
create trigger trg_trc_bx_settings_audit
after insert or update on public.trc_bx_settings
for each row execute function public.trc_bx_settings_audit_trigger();

revoke all on function public.trc_bx_settings_audit_trigger() from public, anon, authenticated;

alter table public.trc_bx_settings enable row level security;
alter table public.trc_bx_settings_audit enable row level security;

drop policy if exists "trc_bx_settings_read_all" on public.trc_bx_settings;
create policy "trc_bx_settings_read_all"
on public.trc_bx_settings
for select
to anon, authenticated
using (true);

revoke all on public.trc_bx_settings from public, anon, authenticated;
grant select on public.trc_bx_settings to anon, authenticated;
grant all on public.trc_bx_settings to service_role;

revoke all on public.trc_bx_settings_audit from public, anon, authenticated;
grant all on public.trc_bx_settings_audit to service_role;

-- ---------------------------------------------------------------------------
-- 2. Saved Fighters (Strict 3-Fighter Limit per Authenticated TRC Member)
-- ---------------------------------------------------------------------------

create table if not exists public.trc_bx_fighters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  slot integer not null check (slot between 1 and 3),
  name text not null check (char_length(btrim(name)) between 2 and 32),
  nickname text not null default '' check (char_length(nickname) <= 28),
  gender text not null check (gender in ('male', 'female')),
  height_cm integer not null check (height_cm between 155 and 206),
  body_type text not null check (
    body_type in ('lean_flyweight', 'welter_athletic', 'middleweight_balanced', 'heavyweight_power')
  ),
  fighting_style text not null check (
    fighting_style in ('out_boxer', 'slugger', 'swarmer', 'counter_puncher', 'boxer_puncher')
  ),
  stance text not null default 'orthodox' check (stance in ('orthodox', 'southpaw')),
  appearance jsonb not null default '{}'::jsonb,
  attributes jsonb not null default '{}'::jsonb,
  equipped_techniques text[] not null default '{}',
  equipped_cosmetics jsonb not null default '{}'::jsonb,
  max_technique_slots integer not null default 2 check (max_technique_slots in (2, 3)),
  training_points integer not null default 0 check (training_points >= 0),
  training_credits integer not null default 0 check (training_credits >= 0),
  xp bigint not null default 0 check (xp >= 0),
  level integer not null default 1 check (level between 1 and 99),
  career_stage text not null default 'Amateur' check (
    career_stage in ('Amateur', 'Contender', 'National Champion', 'TRC World Champion')
  ),
  division text not null default 'Welterweight',
  fights_total integer not null default 0 check (fights_total >= 0),
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  draws integer not null default 0 check (draws >= 0),
  knockouts integer not null default 0 check (knockouts >= 0),
  tournaments_entered integer not null default 0 check (tournaments_entered >= 0),
  championships_won integer not null default 0 check (championships_won >= 0),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_trc_bx_fighters_active_slot
on public.trc_bx_fighters (user_id, slot)
where is_archived = false;

create index if not exists idx_trc_bx_fighters_user
on public.trc_bx_fighters (user_id, is_archived, updated_at desc);

create index if not exists idx_trc_bx_fighters_public_record
on public.trc_bx_fighters (wins desc, knockouts desc)
where is_archived = false;

create or replace function public.trc_bx_enforce_fighter_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active_count integer;
begin
  -- Serialize concurrent inserts/updates for the same member's roster
  perform pg_advisory_xact_lock(hashtext('trc_bx_roster:' || new.user_id::text));

  if new.is_archived = false then
    select count(*)
    into v_active_count
    from public.trc_bx_fighters f
    where f.user_id = new.user_id
      and f.is_archived = false
      and f.id <> new.id;

    if v_active_count >= 3 then
      raise exception 'TRC_BX_MAX_FIGHTERS: Each authenticated member may own at most 3 active saved fighters'
        using errcode = 'P0001';
    end if;
  end if;

  if coalesce(array_length(new.equipped_techniques, 1), 0) > new.max_technique_slots then
    raise exception 'TRC_BX_SLOT_LIMIT: Equipped techniques exceed fighter unlocked slot count (%)'
      , new.max_technique_slots
      using errcode = '22023';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_trc_bx_enforce_fighter_limits on public.trc_bx_fighters;
create trigger trg_trc_bx_enforce_fighter_limits
before insert or update on public.trc_bx_fighters
for each row execute function public.trc_bx_enforce_fighter_limits();

revoke all on function public.trc_bx_enforce_fighter_limits() from public, anon, authenticated;

alter table public.trc_bx_fighters enable row level security;

-- Authenticated members only read/insert/update/delete THEIR OWN fighters directly under RLS;
-- public fighter inspection is served via sanitized server view/API without exposing private fields.
drop policy if exists "trc_bx_fighters_select_own" on public.trc_bx_fighters;
create policy "trc_bx_fighters_select_own"
on public.trc_bx_fighters
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "trc_bx_fighters_insert_own" on public.trc_bx_fighters;
create policy "trc_bx_fighters_insert_own"
on public.trc_bx_fighters
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "trc_bx_fighters_update_own" on public.trc_bx_fighters;
create policy "trc_bx_fighters_update_own"
on public.trc_bx_fighters
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "trc_bx_fighters_delete_own" on public.trc_bx_fighters;
create policy "trc_bx_fighters_delete_own"
on public.trc_bx_fighters
for delete
to authenticated
using ((select auth.uid()) = user_id);

revoke all on public.trc_bx_fighters from public, anon, authenticated;
grant select, insert, update, delete on public.trc_bx_fighters to authenticated;
grant all on public.trc_bx_fighters to service_role;

-- ---------------------------------------------------------------------------
-- 3. Technique Ownership & Mastery (Preserved Across Style Changes)
-- ---------------------------------------------------------------------------

create table if not exists public.trc_bx_fighter_techniques (
  id bigint generated always as identity primary key,
  fighter_id uuid not null references public.trc_bx_fighters(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  technique_id text not null check (char_length(btrim(technique_id)) between 2 and 64),
  mastery_level integer not null default 1 check (mastery_level between 1 and 5),
  mastery_xp integer not null default 0 check (mastery_xp >= 0),
  source text not null default 'starter' check (
    source in ('starter', 'progression', 'shop_purchase', 'training_drill')
  ),
  unlocked_at timestamptz not null default now(),
  unique (fighter_id, technique_id)
);

create index if not exists idx_trc_bx_fighter_techniques_fighter
on public.trc_bx_fighter_techniques (fighter_id, user_id);

alter table public.trc_bx_fighter_techniques enable row level security;

drop policy if exists "trc_bx_fighter_techniques_select_own" on public.trc_bx_fighter_techniques;
create policy "trc_bx_fighter_techniques_select_own"
on public.trc_bx_fighter_techniques
for select
to authenticated
using ((select auth.uid()) = user_id);

revoke all on public.trc_bx_fighter_techniques from public, anon, authenticated;
grant select on public.trc_bx_fighter_techniques to authenticated;
grant all on public.trc_bx_fighter_techniques to service_role;

-- ---------------------------------------------------------------------------
-- 4. Account Cosmetic / Animation / Consumable Inventory
-- ---------------------------------------------------------------------------

create table if not exists public.trc_bx_user_inventory (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null check (char_length(btrim(item_id)) between 2 and 64),
  category text not null check (category in ('technique', 'development', 'cosmetic', 'animation')),
  quantity integer not null default 1 check (quantity >= 0),
  metadata jsonb not null default '{}'::jsonb,
  acquired_at timestamptz not null default now(),
  unique (user_id, item_id)
);

create index if not exists idx_trc_bx_user_inventory_user
on public.trc_bx_user_inventory (user_id, category);

alter table public.trc_bx_user_inventory enable row level security;

drop policy if exists "trc_bx_user_inventory_select_own" on public.trc_bx_user_inventory;
create policy "trc_bx_user_inventory_select_own"
on public.trc_bx_user_inventory
for select
to authenticated
using ((select auth.uid()) = user_id);

revoke all on public.trc_bx_user_inventory from public, anon, authenticated;
grant select on public.trc_bx_user_inventory to authenticated;
grant all on public.trc_bx_user_inventory to service_role;

-- ---------------------------------------------------------------------------
-- 5. Server-Authoritative TRC Boxing Shop Catalogue & Purchase Ledger
-- ---------------------------------------------------------------------------

create table if not exists public.trc_bx_catalog_items (
  id text primary key check (char_length(btrim(id)) between 2 and 64),
  category text not null check (category in ('technique', 'development', 'cosmetic', 'animation')),
  sub_type text not null,
  name text not null,
  description text not null,
  price_trc numeric(14, 4) not null check (price_trc > 0),
  is_consumable boolean not null default false,
  grant_amount integer not null default 1 check (grant_amount >= 1),
  payload jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  sort_order integer not null default 100,
  updated_by uuid null references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.trc_bx_catalog_audit (
  id bigint generated always as identity primary key,
  item_id text not null,
  changed_by uuid null,
  changed_at timestamptz not null default now(),
  before_state jsonb null,
  after_state jsonb not null
);

create or replace function public.trc_bx_catalog_audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trc_bx_catalog_audit (item_id, changed_by, before_state, after_state)
  values (new.id, new.updated_by, to_jsonb(old), to_jsonb(new));
  return new;
end;
$$;

drop trigger if exists trg_trc_bx_catalog_audit on public.trc_bx_catalog_items;
create trigger trg_trc_bx_catalog_audit
after insert or update on public.trc_bx_catalog_items
for each row execute function public.trc_bx_catalog_audit_trigger();

revoke all on function public.trc_bx_catalog_audit_trigger() from public, anon, authenticated;

alter table public.trc_bx_catalog_items enable row level security;
alter table public.trc_bx_catalog_audit enable row level security;

drop policy if exists "trc_bx_catalog_read_active" on public.trc_bx_catalog_items;
create policy "trc_bx_catalog_read_active"
on public.trc_bx_catalog_items
for select
to anon, authenticated
using (active = true);

revoke all on public.trc_bx_catalog_items from public, anon, authenticated;
grant select on public.trc_bx_catalog_items to anon, authenticated;
grant all on public.trc_bx_catalog_items to service_role;

revoke all on public.trc_bx_catalog_audit from public, anon, authenticated;
grant all on public.trc_bx_catalog_audit to service_role;

insert into public.trc_bx_catalog_items
  (id, category, sub_type, name, description, price_trc, is_consumable, grant_amount, payload, sort_order)
values
  -- Techniques
  ('tech_check_hook', 'technique', 'advanced_punch', 'Check Left Hook', 'Pivot-counter hook engineered to catch swarming opponents walking in.', 12.0, false, 1, '{"techniqueId":"tech_check_hook"}', 10),
  ('tech_gazelle_punch', 'technique', 'signature_combo', 'Gazelle Leaping Hook', 'Spring-loaded lead step closing distance with explosive upward arc.', 16.0, false, 1, '{"techniqueId":"tech_gazelle_punch"}', 11),
  ('tech_philly_shoulder_roll', 'technique', 'defense', 'Philly Shoulder Roll', 'Lead shoulder deflection + counter right cross window.', 18.0, false, 1, '{"techniqueId":"tech_philly_shoulder_roll"}', 12),
  ('tech_rope_a_dope', 'technique', 'defense', 'Rope-a-Dope Cover', 'Relaxed high guard conserving stamina while wearing down aggressive foes.', 14.0, false, 1, '{"techniqueId":"tech_rope_a_dope"}', 13),
  ('tech_dempsey_weave', 'technique', 'footwork', 'Pendulum Bob & Weave', 'Rhythmic U-shaped head slip setting up twin body-head hooks.', 15.0, false, 1, '{"techniqueId":"tech_dempsey_weave"}', 14),
  ('tech_liver_rip_combo', 'technique', 'signature_combo', 'Solar-Liver Rip Combo', 'Two-step body hook into tight uppercut draining opponent guard.', 20.0, false, 1, '{"techniqueId":"tech_liver_rip_combo"}', 15),
  -- Development
  ('dev_training_pack_5', 'development', 'training_credits', 'Training Camp Pack (5 Credits)', 'Adds 5 gym training credits to selected fighter for camp drills.', 5.0, true, 5, '{"kind":"training_credits","credits":5}', 20),
  ('dev_training_pack_15', 'development', 'training_credits', 'Pro Camp Pack (15 Credits)', 'Adds 15 gym training credits to selected fighter.', 12.5, true, 15, '{"kind":"training_credits","credits":15}', 21),
  ('dev_third_technique_slot', 'development', 'slot_unlock', 'Third Technique Slot License', 'Unlocks the permanent 3rd specialized technique slot on one fighter.', 40.0, true, 1, '{"kind":"unlock_third_slot"}', 22),
  ('dev_mastery_boost', 'development', 'technique_mastery', 'Mastery Coaching Manual', 'Upgrades an owned technique on selected fighter by +1 mastery level (up to Lv 5).', 10.0, true, 1, '{"kind":"mastery_boost"}', 23),
  -- Cosmetics
  ('cos_gloves_obsidian_gold', 'cosmetic', 'gloves', 'TRC Obsidian & Gold Gloves', 'Championship matte-black leather 10oz gloves with gold wrist trim.', 8.0, false, 1, '{"slot":"gloves","styleId":"obsidian_gold"}', 30),
  ('cos_gloves_emerald_king', 'cosmetic', 'gloves', 'Emerald Crown 10oz Gloves', 'Forest-green pro horsehair gloves with cream lace cuff.', 8.0, false, 1, '{"slot":"gloves","styleId":"emerald_king"}', 31),
  ('cos_shorts_lagos_royal', 'cosmetic', 'shorts', 'Lagos Royal Satin Trunks', 'High-sheen satin trunks with gold waistband trim.', 7.0, false, 1, '{"slot":"shorts","styleId":"lagos_royal"}', 32),
  ('cos_boots_pro_high', 'cosmetic', 'boots', 'Pro Ring Boots — Gold Trim', 'High-cut ankle ring boots with gold stripes.', 6.0, false, 1, '{"slot":"boots","styleId":"gold_pro"}', 33),
  ('cos_hair_cornrows', 'cosmetic', 'hair', 'Ring-Braided Cornrows', 'Clean front-to-back braided scalp style for fight night.', 5.0, false, 1, '{"slot":"hair","styleId":"cornrows"}', 34),
  ('cos_hair_box_braids', 'cosmetic', 'hair', 'Tie-Back Box Braids', 'Custom heavyweight braided hairpiece rigged to head.', 6.0, false, 1, '{"slot":"hair","styleId":"box_braids"}', 35),
  ('cos_hair_mohawk', 'cosmetic', 'hair', 'Championship Mohawk', 'Sculpted crest spikes hairstyle.', 5.0, false, 1, '{"slot":"hair","styleId":"mohawk"}', 36),
  ('cos_tattoo_tribal_sleeve', 'cosmetic', 'tattoo', 'Championship Sleeve Ink', 'Shoulder and forearm ink stamp overlay.', 7.5, false, 1, '{"slot":"tattoo","styleId":"sleeve_ink"}', 37),
  ('cos_robe_championship', 'cosmetic', 'entrance_outfit', 'TRC Walkout Velvet Robe', 'Skinned full-length corner entrance robe worn during ring walks.', 14.0, false, 1, '{"slot":"entranceOutfit","styleId":"royal_robe"}', 38),
  -- Animations
  ('anim_walk_cautious_pro', 'animation', 'ring_walk', 'Stalking Predator Walkout', 'Intense ring-walk gait unlocked for entrance sequences.', 6.0, false, 1, '{"animationId":"walk_cautious_pro"}', 40),
  ('anim_walk_formal_champion', 'animation', 'ring_walk', 'Heavyweight Champion Walk', 'Composed championship entrance walk.', 7.0, false, 1, '{"animationId":"walk_formal_champion"}', 41),
  ('anim_victory_fist_pump', 'animation', 'victory_dance', 'Corner Fist-Pump Salute', 'Championship post-fight fist pump celebration.', 6.0, false, 1, '{"animationId":"victory_fist_pump"}', 42),
  ('anim_celebration_groove', 'animation', 'victory_dance', 'Belt-Line Dance Groove', 'Signature post-fight dance routine.', 8.0, false, 1, '{"animationId":"celebration_groove"}', 43)
on conflict (id) do nothing;

create table if not exists public.trc_bx_paid_operations (
  idempotency_key text primary key check (char_length(btrim(idempotency_key)) between 8 and 120),
  user_id uuid not null references auth.users(id) on delete cascade,
  fighter_id uuid null references public.trc_bx_fighters(id) on delete set null,
  item_id text not null references public.trc_bx_catalog_items(id),
  operation_type text not null,
  amount_trc numeric(14, 4) not null check (amount_trc > 0),
  pricing_version integer not null,
  wallet_tx_id uuid null,
  status text not null check (status in ('pending', 'settled', 'failed')),
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_bx_paid_ops_user
on public.trc_bx_paid_operations (user_id, created_at desc);

alter table public.trc_bx_paid_operations enable row level security;

drop policy if exists "trc_bx_paid_ops_select_own" on public.trc_bx_paid_operations;
create policy "trc_bx_paid_ops_select_own"
on public.trc_bx_paid_operations
for select
to authenticated
using ((select auth.uid()) = user_id);

revoke all on public.trc_bx_paid_operations from public, anon, authenticated;
grant select on public.trc_bx_paid_operations to authenticated;
grant all on public.trc_bx_paid_operations to service_role;

-- ---------------------------------------------------------------------------
-- 6. Atomic Ordinary-TRC-Coin Shop Purchase RPC
-- ---------------------------------------------------------------------------

create or replace function public.trc_bx_purchase_item(
  p_user_id uuid,
  p_item_id text,
  p_idempotency_key text,
  p_fighter_id uuid default null,
  p_target_technique_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.trc_bx_settings%rowtype;
  v_item public.trc_bx_catalog_items%rowtype;
  v_existing public.trc_bx_paid_operations%rowtype;
  v_fighter public.trc_bx_fighters%rowtype;
  v_account_id uuid;
  v_platform_fee_account_id uuid;
  v_available_trc numeric(20, 4);
  v_tx_result jsonb;
  v_tx_id uuid;
  v_tech_id text;
  v_sub_kind text;
  v_already_owned boolean := false;
  v_grant_summary jsonb := '{}'::jsonb;
begin
  if p_user_id is null or p_item_id is null or p_idempotency_key is null
     or char_length(btrim(p_idempotency_key)) < 8 then
    raise exception 'Invalid boxing purchase arguments' using errcode = '22023';
  end if;

  -- Serialize concurrent idempotent retries for same key and user
  perform pg_advisory_xact_lock(hashtext('trc_bx_shop:' || p_user_id::text || ':' || p_idempotency_key));

  select * into v_existing
  from public.trc_bx_paid_operations o
  where o.idempotency_key = p_idempotency_key;

  if found then
    if v_existing.user_id <> p_user_id then
      raise exception 'TRC_BX_IDEMPOTENCY_CONFLICT: Key already used by another account' using errcode = '22023';
    end if;
    return jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'operation', to_jsonb(v_existing)
    );
  end if;

  select * into v_settings from public.trc_bx_settings where id = 1;
  if not found or not v_settings.enabled then
    raise exception 'TRC_BX_DISABLED: TRC Boxing is currently offline' using errcode = 'P0001';
  end if;
  if not v_settings.shop_live_purchasing_enabled or not v_settings.prices_enabled then
    raise exception 'TRC_BX_PURCHASING_GATED: Live TRC Coin purchases are feature-gated until verification completes'
      using errcode = 'P0001';
  end if;

  select * into v_item
  from public.trc_bx_catalog_items c
  where c.id = p_item_id and c.active = true;

  if not found then
    raise exception 'TRC_BX_ITEM_NOT_FOUND: Active shop item not found' using errcode = '22023';
  end if;

  -- Validate fighter ownership when fighter-scoped purchase
  if v_item.category in ('technique', 'development') then
    if p_fighter_id is null then
      raise exception 'TRC_BX_FIGHTER_REQUIRED: Fighter ID required for this purchase' using errcode = '22023';
    end if;
    select * into v_fighter
    from public.trc_bx_fighters f
    where f.id = p_fighter_id and f.user_id = p_user_id and f.is_archived = false
    for update;
    if not found then
      raise exception 'TRC_BX_FIGHTER_FORBIDDEN: Fighter not found on your account' using errcode = '22023';
    end if;
  end if;

  -- Check non-consumable duplicate purchase BEFORE wallet debit
  if v_item.category = 'technique' then
    v_tech_id := v_item.payload->>'techniqueId';
    select exists(
      select 1 from public.trc_bx_fighter_techniques ft
      where ft.fighter_id = p_fighter_id and ft.technique_id = v_tech_id
    ) into v_already_owned;
    if v_already_owned then
      raise exception 'TRC_BX_ALREADY_OWNED: Fighter already owns technique %', v_tech_id using errcode = '22023';
    end if;
  elsif v_item.category in ('cosmetic', 'animation') then
    select exists(
      select 1 from public.trc_bx_user_inventory ui
      where ui.user_id = p_user_id and ui.item_id = v_item.id and ui.quantity > 0
    ) into v_already_owned;
    if v_already_owned then
      raise exception 'TRC_BX_ALREADY_OWNED: Item % already owned on account', v_item.id using errcode = '22023';
    end if;
  elsif v_item.category = 'development' then
    v_sub_kind := coalesce(v_item.payload->>'kind', '');
    if v_sub_kind = 'unlock_third_slot' and v_fighter.max_technique_slots >= 3 then
      raise exception 'TRC_BX_ALREADY_OWNED: Third technique slot is already unlocked on this fighter' using errcode = '22023';
    elsif v_sub_kind = 'mastery_boost' then
      if p_target_technique_id is null then
        raise exception 'TRC_BX_TARGET_REQUIRED: Target technique required for mastery upgrade' using errcode = '22023';
      end if;
      if not exists(
        select 1 from public.trc_bx_fighter_techniques ft
        where ft.fighter_id = p_fighter_id
          and ft.technique_id = p_target_technique_id
          and ft.mastery_level < 5
      ) then
        raise exception 'TRC_BX_MASTERY_UNAVAILABLE: Owned technique not found or already max level 5' using errcode = '22023';
      end if;
    end if;
  end if;

  -- Authoritative ordinary spendable TRC Coin wallet lock & debit ONLY
  -- Never debits promotional or withdrawable prize balances.
  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_ensure_member_classifications(p_user_id);
  perform public.trc_coin_ensure_user_accounts(p_user_id, false);

  select a.id, coalesce(bp.balance, 0)
  into v_account_id, v_available_trc
  from public.trc_coin_accounts a
  left join public.trc_coin_balance_projections bp on bp.account_id = a.id
  where a.code = 'user:' || p_user_id::text || ':trc_coin'
    and a.asset_unit = 'trc_coin'
  for update of a;

  if v_account_id is null then
    raise exception 'TRC_BX_WALLET_NOT_FOUND: Ordinary TRC Coin wallet account missing' using errcode = 'P0001';
  end if;

  if coalesce(v_available_trc, 0) < v_item.price_trc then
    raise exception 'TRC_BX_INSUFFICIENT_BALANCE: Need % spendable TRC Coin, available %',
      v_item.price_trc, coalesce(v_available_trc, 0)
      using errcode = 'P0001';
  end if;

  select a.id into v_platform_fee_account_id
  from public.trc_coin_accounts a
  where a.code = 'platform:trc_coin:fee'
  limit 1;

  if v_platform_fee_account_id is null then
    raise exception 'TRC_BX_PLATFORM_ACCOUNT_MISSING: Fee settlement account missing' using errcode = 'P0001';
  end if;

  v_tx_result := public.trc_coin_post_transaction(
    jsonb_build_object(
      'reference', 'bx_shop:' || p_item_id || ':' || p_idempotency_key,
      'idempotency_key', 'bx_shop:' || p_user_id::text || ':' || p_idempotency_key,
      'actor_user_id', p_user_id,
      'reason', 'TRC Boxing Shop purchase: ' || v_item.name,
      'metadata', jsonb_build_object(
        'feature', 'trc_boxing_shop',
        'item_id', v_item.id,
        'category', v_item.category,
        'fighter_id', p_fighter_id,
        'pricing_version', v_settings.pricing_version
      ),
      'postings', jsonb_build_array(
        jsonb_build_object('account_id', v_account_id, 'amount', -v_item.price_trc, 'reason', 'boxing_shop_debit'),
        jsonb_build_object('account_id', v_platform_fee_account_id, 'amount', v_item.price_trc, 'reason', 'boxing_shop_revenue')
      )
    )
  );
  v_tx_id := nullif(v_tx_result->>'transaction_id', '')::uuid;

  -- Grant entitlement atomically
  if v_item.category = 'technique' then
    insert into public.trc_bx_fighter_techniques (fighter_id, user_id, technique_id, mastery_level, source)
    values (p_fighter_id, p_user_id, v_tech_id, 1, 'shop_purchase');
    v_grant_summary := jsonb_build_object('granted', 'technique', 'technique_id', v_tech_id);
  elsif v_item.category in ('cosmetic', 'animation') then
    insert into public.trc_bx_user_inventory (user_id, item_id, category, quantity, metadata)
    values (p_user_id, v_item.id, v_item.category, 1, v_item.payload)
    on conflict (user_id, item_id) do update set quantity = public.trc_bx_user_inventory.quantity + 1;
    v_grant_summary := jsonb_build_object('granted', v_item.category, 'item_id', v_item.id);
  elsif v_item.category = 'development' then
    if v_sub_kind = 'training_credits' then
      update public.trc_bx_fighters
      set training_credits = training_credits + v_item.grant_amount
      where id = p_fighter_id;
      v_grant_summary := jsonb_build_object('granted', 'training_credits', 'amount', v_item.grant_amount);
    elsif v_sub_kind = 'unlock_third_slot' then
      update public.trc_bx_fighters
      set max_technique_slots = 3
      where id = p_fighter_id;
      v_grant_summary := jsonb_build_object('granted', 'third_slot', 'max_technique_slots', 3);
    elsif v_sub_kind = 'mastery_boost' then
      update public.trc_bx_fighter_techniques
      set mastery_level = least(5, mastery_level + 1)
      where fighter_id = p_fighter_id and technique_id = p_target_technique_id;
      v_grant_summary := jsonb_build_object('granted', 'mastery_boost', 'technique_id', p_target_technique_id);
    end if;
  end if;

  insert into public.trc_bx_paid_operations (
    idempotency_key, user_id, fighter_id, item_id, operation_type,
    amount_trc, pricing_version, wallet_tx_id, status, result
  ) values (
    p_idempotency_key, p_user_id, p_fighter_id, v_item.id, v_item.category,
    v_item.price_trc, v_settings.pricing_version, v_tx_id, 'settled', v_grant_summary
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'item_id', v_item.id,
    'price_trc', v_item.price_trc,
    'wallet_tx_id', v_tx_id,
    'remaining_trc', greatest(0, v_available_trc - v_item.price_trc),
    'grant', v_grant_summary
  );
end;
$$;

revoke all on function public.trc_bx_purchase_item(uuid, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.trc_bx_purchase_item(uuid, text, text, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Permanent Match History, Round-by-Round Stats & Tournaments
-- ---------------------------------------------------------------------------

create table if not exists public.trc_bx_tournaments (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 80),
  format text not null check (
    format in ('amateur', 'professional', 'open_championship', 'equalised_championship')
  ),
  division text not null default 'open',
  max_participants integer not null default 8 check (max_participants in (4, 8, 16, 32)),
  entry_fee_trc numeric(14, 4) not null default 0 check (entry_fee_trc = 0),
  status text not null default 'open' check (status in ('open', 'locked', 'in_progress', 'completed', 'cancelled')),
  created_by uuid null references auth.users(id) on delete set null,
  starts_at timestamptz null,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_bx_tournament_entries (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_bx_tournaments(id) on delete cascade,
  fighter_id uuid not null references public.trc_bx_fighters(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  seed integer null,
  -- Immutable combat build locked at registration so post-registration upgrades cannot alter a live bracket
  locked_fighter_snapshot jsonb not null,
  eliminated_in_round integer null,
  placement integer null,
  registered_at timestamptz not null default now(),
  unique (tournament_id, fighter_id),
  unique (tournament_id, user_id)
);

create index if not exists idx_trc_bx_tournament_entries_fighter
on public.trc_bx_tournament_entries (fighter_id, registered_at desc);

alter table public.trc_bx_tournaments enable row level security;
alter table public.trc_bx_tournament_entries enable row level security;

drop policy if exists "trc_bx_tournaments_read_all" on public.trc_bx_tournaments;
create policy "trc_bx_tournaments_read_all"
on public.trc_bx_tournaments
for select
to anon, authenticated
using (true);

drop policy if exists "trc_bx_tournament_entries_read_own" on public.trc_bx_tournament_entries;
create policy "trc_bx_tournament_entries_read_own"
on public.trc_bx_tournament_entries
for select
to authenticated
using ((select auth.uid()) = user_id);

revoke all on public.trc_bx_tournaments from public, anon, authenticated;
grant select on public.trc_bx_tournaments to anon, authenticated;
grant all on public.trc_bx_tournaments to service_role;

revoke all on public.trc_bx_tournament_entries from public, anon, authenticated;
grant select on public.trc_bx_tournament_entries to authenticated;
grant all on public.trc_bx_tournament_entries to service_role;

create table if not exists public.trc_bx_matches (
  id uuid primary key default gen_random_uuid(),
  fighter_id uuid not null references public.trc_bx_fighters(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  opponent_name text not null,
  opponent_style text not null,
  opponent_rating integer not null check (opponent_rating between 40 and 100),
  mode text not null default 'cpu_bout' check (mode in ('cpu_bout', 'career_bout', 'sparring_drill', 'tournament_bout', 'online_pvp')),
  competition_format text not null default 'amateur' check (
    competition_format in ('amateur', 'professional', 'open_championship', 'equalised_championship')
  ),
  tournament_id uuid null references public.trc_bx_tournaments(id) on delete set null,
  fighter_snapshot jsonb not null,
  outcome text not null check (outcome in ('win', 'loss', 'draw')),
  method text not null check (method in ('KO', 'TKO', 'UD', 'SD', 'MD', 'DRAW', 'DQ')),
  ended_round integer not null check (ended_round between 1 and 12),
  ended_time_sec integer not null check (ended_time_sec between 1 and 180),
  rounds_scheduled integer not null check (rounds_scheduled between 1 and 12),
  landed_total integer not null default 0 check (landed_total >= 0),
  thrown_total integer not null default 0 check (thrown_total >= 0),
  knockdowns_scored integer not null default 0 check (knockdowns_scored >= 0),
  knockdowns_suffered integer not null default 0 check (knockdowns_suffered >= 0),
  judge_scores jsonb not null default '[]'::jsonb,
  xp_awarded integer not null default 0 check (xp_awarded >= 0),
  tp_awarded integer not null default 0 check (tp_awarded >= 0),
  completed_at timestamptz not null default now()
);

create index if not exists idx_trc_bx_matches_fighter
on public.trc_bx_matches (fighter_id, completed_at desc);

create table if not exists public.trc_bx_match_rounds (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.trc_bx_matches(id) on delete cascade,
  round_number integer not null check (round_number between 1 and 12),
  fighter_points integer not null check (fighter_points between 7 and 10),
  opponent_points integer not null check (opponent_points between 7 and 10),
  fighter_thrown integer not null default 0,
  fighter_landed integer not null default 0,
  opponent_thrown integer not null default 0,
  opponent_landed integer not null default 0,
  fighter_knockdowns integer not null default 0,
  opponent_knockdowns integer not null default 0,
  unique (match_id, round_number)
);

create index if not exists idx_trc_bx_match_rounds_match
on public.trc_bx_match_rounds (match_id, round_number);

alter table public.trc_bx_matches enable row level security;
alter table public.trc_bx_match_rounds enable row level security;

drop policy if exists "trc_bx_matches_read_own" on public.trc_bx_matches;
create policy "trc_bx_matches_read_own"
on public.trc_bx_matches
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "trc_bx_match_rounds_read_own" on public.trc_bx_match_rounds;
create policy "trc_bx_match_rounds_read_own"
on public.trc_bx_match_rounds
for select
to authenticated
using (
  exists (
    select 1 from public.trc_bx_matches m
    where m.id = match_id and m.user_id = (select auth.uid())
  )
);

revoke all on public.trc_bx_matches from public, anon, authenticated;
grant select on public.trc_bx_matches to authenticated;
grant all on public.trc_bx_matches to service_role;

revoke all on public.trc_bx_match_rounds from public, anon, authenticated;
grant select on public.trc_bx_match_rounds to authenticated;
grant all on public.trc_bx_match_rounds to service_role;
