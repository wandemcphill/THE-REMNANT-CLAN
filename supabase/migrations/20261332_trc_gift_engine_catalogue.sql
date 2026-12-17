-- Universal Gift Engine: catalogue presentation fields, price history and gift-event indexes.
-- Presentation/admin only. No change to the wallet, ledger or any money RPC:
--   * trc_send_simple_gift keeps charging the live price_trc and storing it in trc_gifts.gross_amount,
--     so changing a price here never rewrites what a past gift cost.
--   * new columns only describe how a gift is shown and where it may be offered.
-- Safe to re-run.

alter table public.trc_simple_gift_catalog
  add column if not exists tier smallint not null default 1,
  add column if not exists animation_key text,
  add column if not exists category text not null default 'general',
  add column if not exists availability text not null default 'everywhere';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'trc_simple_gift_catalog_tier_check'
  ) then
    alter table public.trc_simple_gift_catalog
      add constraint trc_simple_gift_catalog_tier_check check (tier between 1 and 4);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'trc_simple_gift_catalog_availability_check'
  ) then
    alter table public.trc_simple_gift_catalog
      add constraint trc_simple_gift_catalog_availability_check
      check (availability in ('everywhere', 'dm', 'live', 'games'));
  end if;
end $$;

-- Existing launch gifts keep their legacy .svg icons. A CHECK constraint (even NOT VALID) would also fire on any
-- UPDATE of those rows, so raster-only is enforced by a trigger that fires only on INSERT or when asset_url changes.
create or replace function public.trc_simple_gift_require_raster_asset()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or new.asset_url is distinct from old.asset_url)
     and lower(new.asset_url) ~ '\.svg(\?|#|$)' then
    raise exception 'gift asset_url must be a raster image, SVG is not allowed' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists trc_simple_gift_raster_asset_trg on public.trc_simple_gift_catalog;
create trigger trc_simple_gift_raster_asset_trg
  before insert or update on public.trc_simple_gift_catalog
  for each row execute function public.trc_simple_gift_require_raster_asset();

-- Backfill tier / animation / category for the launch and apex gifts (engine ids == slugs).
update public.trc_simple_gift_catalog set tier = 1, animation_key = slug, category = 'respect'
  where slug in ('appreciation', 'handshake', 'friendship');
update public.trc_simple_gift_catalog set tier = 1, animation_key = slug, category = 'energy'
  where slug = 'star';
update public.trc_simple_gift_catalog set tier = 2, animation_key = slug, category = 'energy'
  where slug in ('fire', 'football');
update public.trc_simple_gift_catalog set tier = 2, animation_key = slug, category = 'culture'
  where slug in ('suya', 'talking-drum');
update public.trc_simple_gift_catalog set tier = 3, animation_key = slug, category = 'culture'
  where slug = 'jollof';
update public.trc_simple_gift_catalog set tier = 3, animation_key = slug, category = 'celebration'
  where slug = 'celebration';
update public.trc_simple_gift_catalog set tier = 3, animation_key = slug, category = 'royalty'
  where slug in ('trophy', 'crown');
update public.trc_simple_gift_catalog set tier = 4, animation_key = 'celebration', category = 'apex'
  where slug in ('panda', 'dolphin', 'komodo-dragon', 'polar-bear', 'black-jaguar');

-- Price history: every price edit is recorded; trc_gifts.gross_amount stays the amount charged.
create table if not exists public.trc_simple_gift_price_history (
  id uuid primary key default gen_random_uuid(),
  gift_item_id uuid not null references public.trc_simple_gift_catalog(id) on delete cascade,
  old_price_trc numeric(24, 4) not null,
  new_price_trc numeric(24, 4) not null,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now()
);

create index if not exists idx_trc_simple_gift_price_history_item
  on public.trc_simple_gift_price_history (gift_item_id, changed_at desc);

alter table public.trc_simple_gift_price_history enable row level security;
revoke all on public.trc_simple_gift_price_history from public, anon, authenticated;
grant all on public.trc_simple_gift_price_history to service_role;

create or replace function public.trc_simple_gift_log_price_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.price_trc is distinct from old.price_trc then
    insert into public.trc_simple_gift_price_history (gift_item_id, old_price_trc, new_price_trc, changed_by)
    values (new.id, old.price_trc, new.price_trc, (select auth.uid()));
  end if;
  return new;
end;
$$;

revoke all on function public.trc_simple_gift_log_price_change() from public, anon, authenticated;

drop trigger if exists trc_simple_gift_price_history_trg on public.trc_simple_gift_catalog;
create trigger trc_simple_gift_price_history_trg
  after update of price_trc on public.trc_simple_gift_catalog
  for each row execute function public.trc_simple_gift_log_price_change();

-- Gift event replay and combo lookups are keyed by context and sender.
create index if not exists idx_trc_gifts_context_delivered
  on public.trc_gifts (context_type, context_id, created_at desc)
  where status = 'delivered';

create index if not exists idx_trc_gifts_combo
  on public.trc_gifts (sender_user_id, simple_gift_item_id, context_type, context_id, created_at desc)
  where status = 'delivered';
