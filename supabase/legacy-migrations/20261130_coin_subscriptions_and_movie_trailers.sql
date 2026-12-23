-- ============================================================================
-- THE REMNANT CLAN (TRC)
-- 1. ₦3,000/Month TikTok Coin Buyer & Seller Subscription + Auto-Unlisting Engine
-- 2. Official Movie Trailer Showcase (Uploaded Video Files + YouTube Full Movie CTA)
-- ============================================================================

-- 1. COIN TRADER SUBSCRIPTION SETTINGS (₦3,000 / 30 DAYS)
create table if not exists public.coin_subscription_settings (
  id text primary key default 'trc',
  monthly_fee_ngn integer not null default 3000 check (monthly_fee_ngn > 0),
  duration_days integer not null default 30 check (duration_days >= 1),
  settlement_bank_name text not null default 'OPay / Moniepoint (TRC Coin Desk)',
  settlement_account_number text not null default '8012345678',
  settlement_account_name text not null default 'The Remnant Clan Official',
  payment_instructions text not null default 'Transfer ₦3,000 monthly Coin Trading Pass fee to the official account above, then upload your payment receipt image file below to activate 30 days of buying & selling.',
  auto_activate_on_receipt boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.coin_subscription_settings (id)
values ('trc')
on conflict (id) do nothing;

alter table public.coin_subscription_settings enable row level security;
grant select on public.coin_subscription_settings to anon, authenticated;
grant update on public.coin_subscription_settings to authenticated;

drop policy if exists coin_sub_settings_select on public.coin_subscription_settings;
create policy coin_sub_settings_select
  on public.coin_subscription_settings for select to anon, authenticated using (true);

drop policy if exists coin_sub_settings_update_admin on public.coin_subscription_settings;
create policy coin_sub_settings_update_admin
  on public.coin_subscription_settings for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- 2. COIN TRADER SUBSCRIPTIONS & MONTHLY PAYMENT LEDGER
create table if not exists public.coin_trader_subscriptions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  status text not null default 'active' check (
    status in ('pending_verification', 'active', 'expired', 'suspended')
  ),
  monthly_fee_ngn integer not null default 3000,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_receipt_url text,
  last_payment_ref text,
  renewals_count integer not null default 1,
  updated_at timestamptz not null default now()
);

create index if not exists idx_coin_trader_subs_status_expires
  on public.coin_trader_subscriptions (status, expires_at);

create table if not exists public.coin_trader_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_ngn integer not null default 3000 check (amount_ngn > 0),
  receipt_file_url text not null,
  payment_reference text,
  status text not null default 'approved' check (
    status in ('pending', 'approved', 'revoked')
  ),
  period_start timestamptz,
  period_end timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_coin_trader_payments_user
  on public.coin_trader_payments (user_id, created_at desc);

create index if not exists idx_coin_trader_payments_status
  on public.coin_trader_payments (status, created_at desc);

alter table public.coin_trader_subscriptions enable row level security;
alter table public.coin_trader_payments enable row level security;

grant select on public.coin_trader_subscriptions to anon, authenticated;
grant select on public.coin_trader_payments to authenticated;

drop policy if exists coin_trader_subs_select on public.coin_trader_subscriptions;
create policy coin_trader_subs_select
  on public.coin_trader_subscriptions
  for select
  to anon, authenticated
  using (true);

drop policy if exists coin_trader_payments_select on public.coin_trader_payments;
create policy coin_trader_payments_select
  on public.coin_trader_payments
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_admin())
  );

-- Track auto-unlisting reason on coin_listings
alter table public.coin_listings
  add column if not exists unlisted_reason text;

-- Seed 30-day active subscriptions for existing seeded coin vendors so live demo listings stay valid
insert into public.coin_trader_subscriptions (
  user_id,
  status,
  monthly_fee_ngn,
  started_at,
  expires_at,
  last_payment_ref,
  renewals_count
)
select distinct
  cl.user_id,
  'active',
  3000,
  now() - interval '3 days',
  now() + interval '27 days',
  'SEED-VERIFIED-3000',
  1
from public.coin_listings cl
where cl.status = 'active'
on conflict (user_id) do nothing;

-- Security helper: checks if a user currently holds a non-expired ₦3,000 Coin Trader Subscription (or is Founder)
create or replace function private.has_active_coin_subscription(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    p_user_id is not null and (
      exists (
        select 1 from public.profiles p
        where p.id = p_user_id and p.role = 'mumcy_imisi'
      )
      or exists (
        select 1 from public.coin_trader_subscriptions s
        where s.user_id = p_user_id
          and s.status = 'active'
          and s.expires_at > now()
      )
    ),
    false
  );
$$;

revoke execute on function private.has_active_coin_subscription(uuid) from public, anon;
grant execute on function private.has_active_coin_subscription(uuid) to authenticated;

-- AUTOMATIC EXPIRATION TRACKER & AUTO-UNLISTING SWEEP
create or replace function public.sweep_expired_coin_subscriptions()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expired_subs integer := 0;
  v_unlisted_rows integer := 0;
begin
  -- 1. Flip any active subscriptions whose expires_at has passed to 'expired'
  update public.coin_trader_subscriptions
  set status = 'expired',
      updated_at = now()
  where status = 'active'
    and expires_at <= now();
  get diagnostics v_expired_subs = row_count;

  -- 2. Automatically unlist all 'active' coin_listings belonging to users without an active subscription
  update public.coin_listings cl
  set status = 'paused',
      unlisted_reason = 'subscription_expired'
  where cl.status = 'active'
    and not private.has_active_coin_subscription(cl.user_id);
  get diagnostics v_unlisted_rows = row_count;

  return jsonb_build_object(
    'expired_subscriptions', v_expired_subs,
    'unlisted_listings', v_unlisted_rows
  );
end;
$$;

grant execute on function public.sweep_expired_coin_subscriptions() to anon, authenticated;

-- Optional pg_cron hourly schedule if pg_cron is installed on the database
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'trc-sweep-coin-subscriptions',
      '*/15 * * * *',
      $cron$select public.sweep_expired_coin_subscriptions();$cron$
    );
  end if;
exception when others then
  -- Ignore if pg_cron permissions or extension are not active
  null;
end $$;

-- Enforce active ₦3,000 subscription before creating or activating a coin listing
create or replace function private.enforce_coin_listing_subscription()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- First sweep any expired state for this user
  update public.coin_trader_subscriptions
  set status = 'expired',
      updated_at = now()
  where user_id = new.user_id
    and status = 'active'
    and expires_at <= now();

  if new.status = 'active' then
    if not private.has_active_coin_subscription(new.user_id) then
      raise exception 'Active ₦3,000/month Coin Trader Subscription required to list, buy, or sell coins. Please subscribe or renew first.';
    end if;
    new.unlisted_reason := null;
  end if;

  return new;
end;
$$;

revoke execute on function private.enforce_coin_listing_subscription() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_enforce_coin_listing_subscription') then
    create trigger trg_enforce_coin_listing_subscription
      before insert or update on public.coin_listings
      for each row execute function private.enforce_coin_listing_subscription();
  end if;
end $$;

-- Require active ₦3,000 Coin Subscription (or listing ownership / Admin) to view protected trade WhatsApp contacts or send trade pings
drop policy if exists coin_contacts_select_registered_only on public.coin_listing_contacts;
create policy coin_contacts_select_subscribed_only
  on public.coin_listing_contacts
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_admin())
    or (select private.has_active_coin_subscription((select auth.uid())))
  );

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'coin_trade_pings') then
    drop policy if exists coin_trade_pings_insert on public.coin_trade_pings;
    create policy coin_trade_pings_insert
      on public.coin_trade_pings
      for insert
      to authenticated
      with check (
        (select auth.uid()) = initiator_id
        and (select private.has_active_coin_subscription((select auth.uid())))
      );
  end if;
end $$;

-- Self-service RPC for ANY role (member, moderator, chief_moderator, gifter, partner, affiliate) to subscribe or renew for ₦3,000
create or replace function public.submit_coin_trader_subscription(
  p_receipt_file_url text,
  p_payment_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_cfg record;
  v_existing record;
  v_start timestamptz;
  v_end timestamptz;
  v_payment_id uuid;
  v_relisted integer := 0;
begin
  if v_uid is null then
    raise exception 'Please sign in first to subscribe.';
  end if;

  if coalesce(btrim(p_receipt_file_url), '') = '' then
    raise exception 'Please upload your actual payment receipt image file.';
  end if;

  select * into v_cfg
  from public.coin_subscription_settings
  where id = 'trc';

  select * into v_existing
  from public.coin_trader_subscriptions
  where user_id = v_uid;

  v_start := greatest(now(), coalesce(v_existing.expires_at, now()));
  v_end := v_start + make_interval(days => coalesce(v_cfg.duration_days, 30));

  if coalesce(v_cfg.auto_activate_on_receipt, true) then
    insert into public.coin_trader_payments (
      user_id,
      amount_ngn,
      receipt_file_url,
      payment_reference,
      status,
      period_start,
      period_end
    )
    values (
      v_uid,
      coalesce(v_cfg.monthly_fee_ngn, 3000),
      btrim(p_receipt_file_url),
      nullif(btrim(p_payment_reference), ''),
      'approved',
      now(),
      v_end
    )
    returning id into v_payment_id;

    insert into public.coin_trader_subscriptions (
      user_id,
      status,
      monthly_fee_ngn,
      started_at,
      expires_at,
      last_receipt_url,
      last_payment_ref,
      renewals_count,
      updated_at
    )
    values (
      v_uid,
      'active',
      coalesce(v_cfg.monthly_fee_ngn, 3000),
      now(),
      v_end,
      btrim(p_receipt_file_url),
      nullif(btrim(p_payment_reference), ''),
      1,
      now()
    )
    on conflict (user_id) do update
      set status = 'active',
          monthly_fee_ngn = excluded.monthly_fee_ngn,
          expires_at = v_end,
          last_receipt_url = excluded.last_receipt_url,
          last_payment_ref = excluded.last_payment_ref,
          renewals_count = public.coin_trader_subscriptions.renewals_count + 1,
          updated_at = now();

    -- Automatically re-list previously expired listings upon renewal!
    update public.coin_listings
    set status = 'active',
        unlisted_reason = null
    where user_id = v_uid
      and status = 'paused'
      and unlisted_reason = 'subscription_expired';
    get diagnostics v_relisted = row_count;

    return jsonb_build_object(
      'status', 'active',
      'payment_id', v_payment_id,
      'expires_at', v_end,
      'relisted_listings', v_relisted
    );
  else
    insert into public.coin_trader_payments (
      user_id,
      amount_ngn,
      receipt_file_url,
      payment_reference,
      status
    )
    values (
      v_uid,
      coalesce(v_cfg.monthly_fee_ngn, 3000),
      btrim(p_receipt_file_url),
      nullif(btrim(p_payment_reference), ''),
      'pending'
    )
    returning id into v_payment_id;

    insert into public.coin_trader_subscriptions (
      user_id,
      status,
      monthly_fee_ngn,
      started_at,
      expires_at,
      last_receipt_url,
      last_payment_ref,
      renewals_count,
      updated_at
    )
    values (
      v_uid,
      'pending_verification',
      coalesce(v_cfg.monthly_fee_ngn, 3000),
      now(),
      coalesce(v_existing.expires_at, now()),
      btrim(p_receipt_file_url),
      nullif(btrim(p_payment_reference), ''),
      coalesce(v_existing.renewals_count, 0),
      now()
    )
    on conflict (user_id) do update
      set status = case
            when public.coin_trader_subscriptions.expires_at > now()
                 and public.coin_trader_subscriptions.status = 'active'
              then 'active'
            else 'pending_verification'
          end,
          last_receipt_url = excluded.last_receipt_url,
          last_payment_ref = excluded.last_payment_ref,
          updated_at = now();

    return jsonb_build_object(
      'status', 'pending_verification',
      'payment_id', v_payment_id
    );
  end if;
end;
$$;

grant execute on function public.submit_coin_trader_subscription(text, text) to authenticated;

-- Admin review RPC: approve pending ₦3,000 subscription OR revoke/suspend & auto-unlist fraudulent receipt
create or replace function public.admin_review_coin_subscription(
  p_payment_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay record;
  v_cfg record;
  v_existing record;
  v_end timestamptz;
begin
  if not (select private.is_admin()) then
    raise exception 'Only Mumcy Imisi or Chief Moderators can review Coin Trader subscriptions.';
  end if;

  select * into v_pay from public.coin_trader_payments where id = p_payment_id;
  if not found then
    raise exception 'Payment record not found.';
  end if;

  select * into v_cfg from public.coin_subscription_settings where id = 'trc';
  select * into v_existing from public.coin_trader_subscriptions where user_id = v_pay.user_id;

  if p_action = 'approve' then
    v_end := greatest(now(), coalesce(v_existing.expires_at, now()))
             + make_interval(days => coalesce(v_cfg.duration_days, 30));

    update public.coin_trader_payments
    set status = 'approved',
        period_start = now(),
        period_end = v_end,
        reviewed_by = (select auth.uid())
    where id = p_payment_id;

    insert into public.coin_trader_subscriptions (
      user_id,
      status,
      monthly_fee_ngn,
      started_at,
      expires_at,
      last_receipt_url,
      last_payment_ref,
      renewals_count,
      updated_at
    )
    values (
      v_pay.user_id,
      'active',
      v_pay.amount_ngn,
      now(),
      v_end,
      v_pay.receipt_file_url,
      v_pay.payment_reference,
      1,
      now()
    )
    on conflict (user_id) do update
      set status = 'active',
          expires_at = v_end,
          last_receipt_url = v_pay.receipt_file_url,
          renewals_count = public.coin_trader_subscriptions.renewals_count + 1,
          updated_at = now();

    update public.coin_listings
    set status = 'active',
        unlisted_reason = null
    where user_id = v_pay.user_id
      and status = 'paused'
      and unlisted_reason in ('subscription_expired', 'admin_suspended');

    return jsonb_build_object('ok', true, 'status', 'active', 'expires_at', v_end);
  elsif p_action = 'revoke' then
    update public.coin_trader_payments
    set status = 'revoked',
        reviewed_by = (select auth.uid())
    where id = p_payment_id;

    update public.coin_trader_subscriptions
    set status = 'suspended',
        expires_at = now() - interval '1 second',
        updated_at = now()
    where user_id = v_pay.user_id;

    update public.coin_listings
    set status = 'paused',
        unlisted_reason = 'admin_suspended'
    where user_id = v_pay.user_id
      and status = 'active';

    return jsonb_build_object('ok', true, 'status', 'suspended');
  else
    raise exception 'Invalid action: expected approve or revoke';
  end if;
end;
$$;

grant execute on function public.admin_review_coin_subscription(uuid, text) to authenticated;

-- ============================================================================
-- 3. MOVIE TRAILER SHOWCASE STUDIO (UPLOADED VIDEO FILE + YOUTUBE FULL MOVIE CTA)
-- ============================================================================
create table if not exists public.movie_trailers (
  id uuid primary key default gen_random_uuid(),
  uploaded_by uuid references public.profiles(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 180),
  genre text not null default 'Nollywood & Faith Drama',
  synopsis text not null,
  starring_or_director text,
  release_badge text not null default 'Official Trailer',
  video_file_url text not null,
  poster_file_url text,
  duration_seconds integer,
  full_movie_url text not null,
  cta_label text not null default 'Watch Full Movie on YouTube',
  is_featured boolean not null default false,
  views_count integer not null default 0,
  likes_count integer not null default 0,
  youtube_clicks_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_movie_trailers_featured_created
  on public.movie_trailers (is_featured desc, created_at desc);

create index if not exists idx_movie_trailers_uploaded_by
  on public.movie_trailers (uploaded_by);

create table if not exists public.movie_trailer_likes (
  trailer_id uuid not null references public.movie_trailers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (trailer_id, user_id)
);

create index if not exists idx_movie_trailer_likes_user
  on public.movie_trailer_likes (user_id);

create or replace function private.sync_movie_trailer_likes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.movie_trailers
    set likes_count = likes_count + 1
    where id = new.trailer_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.movie_trailers
    set likes_count = greatest(0, likes_count - 1)
    where id = old.trailer_id;
    return old;
  end if;
  return null;
end;
$$;

revoke execute on function private.sync_movie_trailer_likes() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_sync_movie_trailer_likes') then
    create trigger trg_sync_movie_trailer_likes
      after insert or delete on public.movie_trailer_likes
      for each row execute function private.sync_movie_trailer_likes();
  end if;
end $$;

create or replace function public.record_trailer_engagement(
  p_trailer_id uuid,
  p_event text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_event = 'view' then
    update public.movie_trailers
    set views_count = views_count + 1
    where id = p_trailer_id;
  elsif p_event = 'youtube_click' then
    update public.movie_trailers
    set youtube_clicks_count = youtube_clicks_count + 1
    where id = p_trailer_id;
  end if;
end;
$$;

grant execute on function public.record_trailer_engagement(uuid, text) to anon, authenticated;

alter table public.movie_trailers enable row level security;
alter table public.movie_trailer_likes enable row level security;

grant select on public.movie_trailers, public.movie_trailer_likes to anon, authenticated;
grant insert, update, delete on public.movie_trailers to authenticated;
grant insert, delete on public.movie_trailer_likes to authenticated;

drop policy if exists movie_trailers_select on public.movie_trailers;
create policy movie_trailers_select
  on public.movie_trailers for select to anon, authenticated using (true);

drop policy if exists movie_trailers_write_staff on public.movie_trailers;
create policy movie_trailers_write_staff
  on public.movie_trailers for all to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

drop policy if exists movie_trailer_likes_select on public.movie_trailer_likes;
create policy movie_trailer_likes_select
  on public.movie_trailer_likes for select to anon, authenticated using (true);

drop policy if exists movie_trailer_likes_insert on public.movie_trailer_likes;
create policy movie_trailer_likes_insert
  on public.movie_trailer_likes for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists movie_trailer_likes_delete on public.movie_trailer_likes;
create policy movie_trailer_likes_delete
  on public.movie_trailer_likes for delete to authenticated
  using ((select auth.uid()) = user_id);

notify pgrst, 'reload schema';
