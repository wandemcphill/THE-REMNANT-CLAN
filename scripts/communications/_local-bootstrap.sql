-- Disposable predecessor schema for the communications harness. Do not deploy this file.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema if not exists auth;
create schema if not exists private;
grant usage on schema public to anon, authenticated, service_role;
grant usage on schema private to authenticated, service_role;
grant usage on schema extensions to anon, authenticated, service_role;

create or replace function auth.uid()
returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function auth.role()
returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user);
$$;

create table if not exists public.profiles (
  id uuid primary key,
  role text not null default 'member',
  username text,
  display_name text,
  loyalty_points integer not null default 0,
  raffle_tickets integer not null default 0,
  created_at timestamptz not null default now()
);

create or replace function private.is_staff()
returns boolean language sql stable as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('staff', 'admin', 'mumcy_imisi')
  );
$$;

create or replace function public.trc_official_platform_profile_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id
  from public.profiles
  where role = 'mumcy_imisi'
  order by created_at asc nulls last, id asc
  limit 1;
$$;

create or replace function private.is_admin()
returns boolean language sql stable as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('admin', 'mumcy_imisi', 'chief_moderator')
  );
$$;

create table if not exists public.member_audience_crm (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  gender text,
  age_range text,
  email text,
  whatsapp_phone text,
  opt_in_email boolean not null default true,
  opt_in_whatsapp boolean not null default true,
  unsubscribe_token text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
  reward_claimed boolean not null default false,
  dismissed_prompt boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trc_page_follows (
  id uuid primary key default gen_random_uuid(),
  follower_user_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null,
  target_id uuid not null,
  created_at timestamptz not null default now(),
  unique (follower_user_id, target_type, target_id)
);

create table if not exists public.box_events (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid,
  category_id uuid,
  created_by uuid references public.profiles(id),
  title text not null,
  description text,
  starts_at timestamptz not null default now(),
  status text not null default 'open',
  host_page_type text,
  host_page_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.box_applications (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.box_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  status text not null default 'pending',
  votes_count integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.affiliate_communities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id),
  slug text not null unique,
  community_name text not null,
  is_live_now boolean not null default false,
  live_title text,
  live_stream_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_raffle_draws (
  id uuid primary key default gen_random_uuid(),
  weekday integer not null,
  ticket_price numeric(24, 4) not null,
  winner_count integer not null,
  draw_time_local time not null,
  timezone text not null default 'Africa/Lagos',
  distribution text not null default 'equal',
  status text not null default 'scheduled',
  sales_close_at timestamptz,
  draw_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_raffle_tickets (
  id uuid primary key default gen_random_uuid(),
  draw_id uuid not null references public.trc_raffle_draws(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  ticket_number integer not null,
  consent_accepted_at timestamptz not null default now(),
  age_attested_18 boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_raffle_results (
  id uuid primary key default gen_random_uuid(),
  draw_id uuid not null references public.trc_raffle_draws(id) on delete cascade,
  rank integer not null,
  ticket_id uuid not null references public.trc_raffle_tickets(id),
  winner_user_id uuid not null references public.profiles(id),
  payout_amount numeric(24, 4) not null,
  created_at timestamptz not null default now(),
  unique (draw_id, winner_user_id)
);

create table if not exists public.trc_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references public.profiles(id) on delete cascade,
  actor_user_id uuid,
  kind text not null check (kind in (
    'gift_received', 'comment', 'like', 'vote', 'follow', 'entry_featured',
    'campaign_reward', 'competition_status'
  )),
  title text not null,
  body text,
  context_type text,
  context_id uuid,
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text not null unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.trc_notify(
  p_recipient uuid,
  p_actor uuid,
  p_kind text,
  p_title text,
  p_body text default null,
  p_context_type text default null,
  p_context_id uuid default null,
  p_payload jsonb default '{}'::jsonb,
  p_idempotency_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text := coalesce(nullif(p_idempotency_key, ''), gen_random_uuid()::text);
  v_id uuid;
begin
  insert into public.trc_notifications (
    recipient_user_id, actor_user_id, kind, title, body,
    context_type, context_id, payload, idempotency_key
  ) values (
    p_recipient, p_actor, p_kind, p_title, p_body,
    p_context_type, p_context_id, coalesce(p_payload, '{}'::jsonb), v_key
  )
  on conflict (idempotency_key) do update set title = excluded.title
  returning id into v_id;
  return v_id;
end;
$$;
