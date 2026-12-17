-- =============================================================================
-- TRC CONNECTIONS (Love, Friends, Requests, Nikah, Introductions, Blueprint) — core schema
--
-- Design rules
--   * Identity is the existing TRC account: every row references public.profiles(id). No second account system.
--   * Every table is service-role only (RLS enabled, NO policy for anon/authenticated). All reads and writes go
--     through the Next.js server (src/lib/connections), which applies the eligibility, privacy and projection
--     engines. Members can never read another member's Connections rows through PostgREST.
--   * Sensitive data lives in dedicated tables (date of birth, religion/ethnicity, contact) and is never returned
--     by general profile endpoints.
--
-- Rollback (development only):
--   drop the connections_* tables in reverse dependency order; nothing outside connections_* is altered by this file.
-- =============================================================================

-- 1. Settings (single versioned row, admin managed) --------------------------------
create table if not exists public.connections_settings (
  id text primary key default 'default' check (id = 'default'),
  config jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.connections_settings (id, config) values ('default', '{}'::jsonb) on conflict (id) do nothing;

-- 2. Profiles ------------------------------------------------------------------------
create table if not exists public.connections_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 40),
  gender text not null check (gender in ('man', 'woman', 'non_binary')),
  headline text not null default '' check (char_length(headline) <= 120),
  bio text not null default '' check (char_length(bio) <= 1200),
  country_code text not null default '',
  state_region text not null default '',
  city text not null default '',
  locality text not null default '',
  -- Approximate position only (rounded to ~2 km cells). Exact coordinates are never stored.
  lat_cell numeric(7, 3),
  lng_cell numeric(7, 3),
  enabled_pillars text[] not null default '{}'::text[],
  vis_love text not null default 'completely_hidden' check (vis_love in ('discoverable', 'private_browsing', 'request_only', 'completely_hidden')),
  vis_friends text not null default 'completely_hidden' check (vis_friends in ('discoverable', 'private_browsing', 'request_only', 'completely_hidden')),
  vis_nikah text not null default 'completely_hidden' check (vis_nikah in ('discoverable', 'private_browsing', 'request_only', 'completely_hidden')),
  show_distance boolean not null default true,
  photo_mode text not null default 'normal' check (photo_mode in ('normal', 'face_blurred', 'silhouette')),
  romantic_intentions text[] not null default '{}'::text[],
  romantic_interested_in text[] not null default '{}'::text[],
  friendship_categories text[] not null default '{}'::text[],
  friendship_genders text[] not null default '{}'::text[],
  interests text[] not null default '{}'::text[],
  languages text[] not null default '{}'::text[],
  attributes jsonb not null default '{}'::jsonb,
  nikah jsonb not null default '{}'::jsonb,
  allow_introductions boolean not null default true,
  allow_reciprocal_fit boolean not null default false,
  intro_video_media_id uuid,
  status text not null default 'active' check (status in ('active', 'deactivated', 'suspended', 'deleted')),
  snoozed_until timestamptz,
  completion_score smallint not null default 0 check (completion_score between 0 and 100),
  profile_version text not null default '',
  activated_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_connections_profiles_geo on public.connections_profiles (country_code, lat_cell, lng_cell) where status = 'active';
create index if not exists idx_connections_profiles_gender on public.connections_profiles (country_code, gender) where status = 'active';
create index if not exists idx_connections_profiles_pillars on public.connections_profiles using gin (enabled_pillars);
create index if not exists idx_connections_profiles_active_at on public.connections_profiles (last_active_at desc) where status = 'active';

-- Date of birth: private, locked after submission, never returned by profile endpoints.
create table if not exists public.connections_private_dob (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  date_of_birth date not null,
  source text not null default 'self_declared' check (source in ('self_declared', 'didit', 'manual')),
  locked_at timestamptz not null default now()
);

-- 18+ is database-enforced: an underage row can never be stored, and the date can never be edited afterwards
-- (corrections go through a staff RPC / verification flow that deletes and re-inserts with an audit entry).
create or replace function public.connections_dob_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.date_of_birth > (current_date - interval '18 years')::date then
      raise exception 'Connections is restricted to adults aged 18 and above' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.date_of_birth is distinct from old.date_of_birth then
    raise exception 'Date of birth is locked' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_connections_dob_guard on public.connections_private_dob;
create trigger trg_connections_dob_guard before insert or update on public.connections_private_dob
  for each row execute function public.connections_dob_guard();

-- Voluntary, consent-gated sensitive attributes.
create table if not exists public.connections_profile_sensitive (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  religion text,
  denomination text,
  ethnicity text,
  disclose_religion boolean not null default false,
  disclose_ethnicity boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Private contact (WhatsApp share). Only released per chat when its owner enables the share toggle.
create table if not exists public.connections_private_contact (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  whatsapp_e164 text check (whatsapp_e164 is null or whatsapp_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  updated_at timestamptz not null default now()
);

-- 3. Geography (maintainable hierarchy: country > region > city/LGA > locality) ------
create table if not exists public.connections_geo_places (
  id text primary key,
  parent_id text references public.connections_geo_places(id) on delete cascade,
  kind text not null check (kind in ('country', 'region', 'city', 'locality')),
  country_code text not null,
  name text not null,
  lat numeric(8, 5),
  lng numeric(8, 5),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists idx_connections_geo_parent on public.connections_geo_places (parent_id, kind) where is_active;
create index if not exists idx_connections_geo_country on public.connections_geo_places (country_code, kind) where is_active;

-- 4. Questionnaire -----------------------------------------------------------------------
create table if not exists public.connections_question_bank (
  id text primary key,
  category text not null,
  pillars text[] not null default '{love}'::text[],
  type text not null check (type in ('single_choice', 'multiple_choice', 'a_or_b', 'yes_no', 'rating_scale', 'numeric', 'short_text', 'long_text')),
  prompt text not null check (char_length(prompt) between 3 and 400),
  options text[] not null default '{}'::text[],
  min_value numeric,
  max_value numeric,
  weight smallint not null default 3 check (weight between 1 and 5),
  dimension text not null default 'values' check (dimension in ('values', 'lifestyle', 'faith', 'goals', 'other')),
  is_dealbreaker_capable boolean not null default false,
  is_optional boolean not null default true,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.connections_answers (
  user_id uuid not null references public.profiles(id) on delete cascade,
  question_id text not null references public.connections_question_bank(id) on delete cascade,
  value jsonb not null,
  is_dealbreaker boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

-- 5. Media (originals are private; only approved derivatives are ever delivered) ---------
create table if not exists public.connections_media (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('photo', 'video')),
  is_intro boolean not null default false,
  original_key text not null,
  display_key text,
  blurred_key text,
  silhouette_key text,
  poster_key text,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  duration_seconds numeric(6, 2),
  is_primary boolean not null default false,
  is_private_album boolean not null default false,
  sort_order smallint not null default 0,
  moderation_status text not null default 'pending' check (moderation_status in ('pending', 'approved', 'rejected', 'removed')),
  moderation_reason text,
  moderated_by uuid references public.profiles(id) on delete set null,
  moderated_at timestamptz,
  created_at timestamptz not null default now(),
  constraint connections_media_video_len check (kind <> 'video' or (duration_seconds is not null and duration_seconds > 0 and duration_seconds <= 60)),
  constraint connections_media_intro_len check (not is_intro or (kind = 'video' and duration_seconds <= 30))
);
create index if not exists idx_connections_media_owner on public.connections_media (owner_user_id, sort_order) where moderation_status <> 'removed';
create index if not exists idx_connections_media_queue on public.connections_media (created_at) where moderation_status = 'pending';
create unique index if not exists uq_connections_media_one_intro on public.connections_media (owner_user_id) where is_intro and moderation_status <> 'removed';

-- Hard caps: max 10 live photos, max 3 live videos (intro video counts as one of the 3).
create or replace function public.connections_media_caps()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  if new.moderation_status in ('removed', 'rejected') then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('connections_media:' || new.owner_user_id::text));
  select count(*) into v_count
  from public.connections_media m
  where m.owner_user_id = new.owner_user_id
    and m.kind = new.kind
    and m.moderation_status in ('pending', 'approved')
    and (tg_op = 'INSERT' or m.id <> new.id);
  if new.kind = 'photo' and v_count >= 10 then
    raise exception 'A maximum of 10 profile photographs is allowed' using errcode = 'P0001';
  end if;
  if new.kind = 'video' and v_count >= 3 then
    raise exception 'A maximum of 3 profile videos is allowed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_connections_media_caps on public.connections_media;
create trigger trg_connections_media_caps before insert or update of moderation_status on public.connections_media
  for each row execute function public.connections_media_caps();

-- Per-recipient reveal permissions (single photo, selected photos, or the private album).
create table if not exists public.connections_photo_permissions (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  grantee_user_id uuid not null references public.profiles(id) on delete cascade,
  scope text not null check (scope in ('single_image', 'selected_images', 'private_album')),
  media_ids uuid[] not null default '{}'::uuid[],
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  check (owner_user_id <> grantee_user_id)
);
create unique index if not exists uq_connections_photo_perm_active on public.connections_photo_permissions (owner_user_id, grantee_user_id, scope) where revoked_at is null;
create index if not exists idx_connections_photo_perm_grantee on public.connections_photo_permissions (grantee_user_id) where revoked_at is null;

-- 6. Verification ----------------------------------------------------------------------------
create table if not exists public.connections_verification_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null check (provider in ('didit', 'manual')),
  step text not null default 'identity_liveness' check (step in ('identity_liveness', 'age')),
  status text not null default 'pending' check (status in ('pending', 'verified', 'failed', 'rejected', 'expired', 'manual_review')),
  provider_session_id text,
  provider_event_id text,
  verified_at timestamptz,
  expires_at timestamptz,
  reviewer_id uuid references public.profiles(id) on delete set null,
  decision_reason text,
  evidence_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint connections_verification_manual_audit check (
    provider <> 'manual' or status in ('pending', 'manual_review') or (reviewer_id is not null and decision_reason is not null)
  )
);
create unique index if not exists uq_connections_verification_session on public.connections_verification_records (provider_session_id) where provider_session_id is not null;
create index if not exists idx_connections_verification_user on public.connections_verification_records (user_id, created_at desc);
create index if not exists idx_connections_verification_review on public.connections_verification_records (created_at) where status = 'manual_review';

-- Webhook replay / idempotency ledger.
create table if not exists public.connections_webhook_events (
  event_id text primary key,
  provider text not null,
  session_id text,
  received_at timestamptz not null default now(),
  outcome text not null default 'processed'
);

-- 7. Saved searches -------------------------------------------------------------------------
create table if not exists public.connections_saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  pillar text not null check (pillar in ('love', 'friends', 'nikah')),
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

-- 8. Audit log (append-only) ---------------------------------------------------------------
create table if not exists public.connections_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.profiles(id) on delete set null,
  actor_role text,
  action text not null,
  subject_type text,
  subject_id text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_connections_audit_created on public.connections_audit_logs (created_at desc);
create index if not exists idx_connections_audit_subject on public.connections_audit_logs (subject_type, subject_id);

create or replace function public.connections_audit_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'connections_audit_logs is append-only' using errcode = '42501';
end;
$$;
drop trigger if exists trg_connections_audit_immutable on public.connections_audit_logs;
create trigger trg_connections_audit_immutable before update or delete on public.connections_audit_logs
  for each row execute function public.connections_audit_immutable();

-- 9. Lock everything to the service role ------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'connections_settings', 'connections_profiles', 'connections_private_dob', 'connections_profile_sensitive',
    'connections_private_contact', 'connections_geo_places', 'connections_question_bank', 'connections_answers',
    'connections_media', 'connections_photo_permissions', 'connections_verification_records',
    'connections_webhook_events', 'connections_saved_searches', 'connections_audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_deny_all', t);
    execute format('create policy %I on public.%I for all to authenticated using (false) with check (false)', t || '_deny_all', t);
  end loop;
end $$;
