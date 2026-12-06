-- Disposable local schema for PR #16 media/TikTok integrity tests.
-- Safe for throwaway Postgres only. Not for production.

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;

create schema if not exists auth;
create schema if not exists private;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function auth.role()
returns text
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user);
$$;

create table if not exists public.profiles (
  id uuid primary key,
  role text not null default 'member',
  handle text,
  created_at timestamptz not null default now()
);

create or replace function private.is_staff()
returns boolean
language sql
stable
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role in ('staff', 'admin', 'mumcy_imisi')
  );
$$;

create or replace function private.is_platform_owner()
returns boolean
language sql
stable
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'mumcy_imisi'
  );
$$;

create table if not exists public.box_events (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'local-box',
  status text not null default 'open',
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists display_name text;

create table if not exists public.box_applications (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.box_events(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  applicant_user_id uuid references public.profiles(id) on delete set null,
  full_name text,
  tiktok_handle text,
  representing_group text,
  pitch_note text,
  support_tiktok_coins numeric(24,4) not null default 0,
  support_target_coins numeric(24,4),
  intro_mode text,
  intro_text text,
  intro_video_url text,
  intro_photo_url text,
  intro_thumbnail_url text,
  media_url text,
  intro_video_duration_seconds numeric(10,2),
  qa_responses jsonb not null default '[]'::jsonb,
  beneficiary_profile_id uuid,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create table if not exists public.box_support_events (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.box_events(id) on delete cascade,
  application_id uuid not null references public.box_applications(id) on delete cascade,
  source text not null check (source in ('trc_gift', 'tiktok_external')),
  coin_units numeric(24,4) not null check (coin_units > 0),
  external_event_id text,
  ledger_transaction_id uuid,
  actor_user_id uuid references public.profiles(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create unique index if not exists box_support_events_external_uidx
  on public.box_support_events (source, external_event_id)
  where external_event_id is not null;

create table if not exists public.tiktok_gift_events (
  id uuid primary key default gen_random_uuid(),
  sender_user_id uuid references public.profiles(id) on delete set null,
  sender_tiktok_handle text not null,
  sender_display_name text not null,
  sender_avatar_url text,
  sender_followers bigint not null default 0,
  sender_likes bigint not null default 0,
  gift_scope text not null check (
    gift_scope in ('host_stream', 'box_contestant', 'destiny_helper_rain')
  ),
  recipient_handle text not null default '@contestant',
  people_blessed_count integer not null default 1 check (people_blessed_count >= 1),
  gift_name text not null default 'TikTok Gift',
  coins_spent integer not null check (coins_spent > 0),
  source text not null default 'live_connector',
  external_event_id text unique,
  gifted_at timestamptz not null default now(),
  box_allocation_status text,
  box_allocation_error text,
  box_support_event_id uuid
);

create table if not exists public.trc_media_upload_intents (
  id uuid primary key default gen_random_uuid(),
  uploader_user_id uuid not null references public.profiles(id) on delete cascade,
  purpose text not null check (purpose in ('battle')),
  expected_resource_type text not null check (expected_resource_type in ('video', 'image')),
  asset_public_id text not null,
  provider text not null default 'cloudinary',
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (asset_public_id)
);

create table if not exists public.trc_media_verifications (
  id uuid primary key default gen_random_uuid(),
  intent_id uuid not null references public.trc_media_upload_intents(id) on delete restrict,
  uploader_user_id uuid not null references public.profiles(id) on delete cascade,
  purpose text not null check (purpose = 'battle'),
  asset_public_id text not null,
  asset_url text,
  resource_type text not null check (resource_type = 'video'),
  duration_seconds numeric(12,3) not null,
  byte_size bigint not null default 0,
  verified_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  consumed_by_application_id uuid references public.box_applications(id) on delete set null,
  unique (asset_public_id)
);

grant usage on schema public to anon, authenticated, service_role;
grant select on all tables in schema public to anon, authenticated;
-- Test-only privilege to exercise the media-column trigger as authenticated.
grant insert, update on public.box_applications to authenticated;
grant all on all tables in schema public to service_role;
