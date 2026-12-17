-- =============================================================================
-- TRC CONNECTIONS — social graph, requests, introductions, Nikah Wali, activities, chat bridge
--
-- * Reuses public.dm_threads / public.dm_messages for ALL private conversations (no second chat engine) and
--   public.trc_dm_blocks for blocks (one block list for the whole platform).
-- * connections_matches is the single authorisation row for a Connections conversation: a thread with
--   access_mode = 'connections' can only carry messages while an ACTIVE match exists for the pair.
-- * Mutual like, accepting an interest and mutual introduction consent are transactional RPCs (advisory lock +
--   unique keys) so concurrent actions never create duplicate matches or conversations.
-- =============================================================================

-- 1. Reactions, saves, views -------------------------------------------------------------
create table if not exists public.connections_reactions (
  actor_user_id uuid not null references public.profiles(id) on delete cascade,
  target_user_id uuid not null references public.profiles(id) on delete cascade,
  pillar text not null check (pillar in ('love', 'friends', 'nikah')),
  kind text not null check (kind in ('like', 'pass')),
  created_at timestamptz not null default now(),
  primary key (actor_user_id, target_user_id, pillar),
  check (actor_user_id <> target_user_id)
);
create index if not exists idx_connections_reactions_target on public.connections_reactions (target_user_id, pillar) where kind = 'like';

create table if not exists public.connections_saved_profiles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  target_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, target_user_id),
  check (user_id <> target_user_id)
);

create table if not exists public.connections_profile_views (
  viewer_user_id uuid not null references public.profiles(id) on delete cascade,
  target_user_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (viewer_user_id, target_user_id),
  check (viewer_user_id <> target_user_id)
);
create index if not exists idx_connections_views_target on public.connections_profile_views (target_user_id, viewed_at desc);

-- 2. Matches (the authorisation row for a conversation) -----------------------------------
create table if not exists public.connections_matches (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  pillar text not null check (pillar in ('love', 'friends', 'nikah')),
  origin_type text not null check (origin_type in ('love_like', 'friends_like', 'nikah_like', 'request_accepted', 'introduction_accepted')),
  origin_ref text,
  status text not null default 'active' check (status in ('active', 'unmatched')),
  thread_id uuid references public.dm_threads(id) on delete set null,
  created_at timestamptz not null default now(),
  unmatched_at timestamptz,
  unmatched_by uuid references public.profiles(id) on delete set null,
  check (user_a < user_b),
  unique (user_a, user_b, pillar)
);
create index if not exists idx_connections_matches_a on public.connections_matches (user_a) where status = 'active';
create index if not exists idx_connections_matches_b on public.connections_matches (user_b) where status = 'active';

-- Per-chat WhatsApp share. Off by default; only the number's OWNER can switch it on; either side can ask.
create table if not exists public.connections_chat_whatsapp (
  match_id uuid not null references public.connections_matches(id) on delete cascade,
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  enabled boolean not null default false,
  requested_at timestamptz,
  enabled_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (match_id, owner_user_id)
);

-- In-chat game / quiz challenges. The game itself is the EXISTING TRC challenge system (public.trc_challenges
-- -> arena matches); this row only binds a challenge to the Connections match that authorised it.
create table if not exists public.connections_chat_challenges (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.connections_matches(id) on delete cascade,
  challenger_user_id uuid not null references public.profiles(id) on delete cascade,
  challenged_user_id uuid not null references public.profiles(id) on delete cascade,
  game_type text not null,
  mode text not null,
  challenge_id uuid,
  challenge_token text,
  dm_message_id uuid,
  message text not null default '',
  status text not null default 'proposed' check (status in ('proposed', 'accepted', 'declined', 'cancelled', 'expired', 'completed')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  expires_at timestamptz not null,
  check (challenger_user_id <> challenged_user_id)
);
create unique index if not exists uq_connections_chat_challenge_open on public.connections_chat_challenges (match_id) where status = 'proposed';
create index if not exists idx_connections_chat_challenges_match on public.connections_chat_challenges (match_id, created_at desc);

-- 3. Requests ---------------------------------------------------------------------------------
create table if not exists public.connections_requests (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text not null default '' check (char_length(description) <= 1500),
  category text not null,
  pillar text not null check (pillar in ('love', 'friends', 'nikah')),
  audience text not null default 'any' check (audience in ('men', 'women', 'any')),
  age_min smallint check (age_min is null or age_min >= 18),
  age_max smallint check (age_max is null or age_max <= 100),
  country_code text not null default '',
  state_region text not null default '',
  city text not null default '',
  locality text not null default '',
  radius_km integer not null default 25 check (radius_km between 1 and 20000),
  duration_days smallint not null default 14 check (duration_days between 1 and 90),
  visibility text not null default 'all_eligible' check (visibility in ('all_eligible', 'verified_only', 'same_city_only')),
  media_permission text not null default 'none' check (media_permission in ('none', 'on_accept')),
  message_required boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published', 'paused', 'expired', 'completed', 'cancelled')),
  tier text not null default 'standard' check (tier in ('standard', 'premium', 'featured')),
  promoted_until timestamptz,
  published_at timestamptz,
  expires_at timestamptz,
  submission_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (age_min is null or age_max is null or age_min <= age_max)
);
create index if not exists idx_connections_requests_feed on public.connections_requests (country_code, pillar, category, published_at desc) where status = 'published';
create index if not exists idx_connections_requests_owner on public.connections_requests (owner_user_id, status);
create index if not exists idx_connections_requests_expiry on public.connections_requests (expires_at) where status in ('published', 'paused');

-- Lifecycle: DRAFT -> PUBLISHED -> PAUSED -> EXPIRED / COMPLETED / CANCELLED (terminal states are final).
create or replace function public.connections_request_lifecycle()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = old.status then
    return new;
  end if;
  if old.status in ('expired', 'completed', 'cancelled') then
    raise exception 'Request is % and cannot change status', old.status using errcode = 'P0001';
  end if;
  if old.status = 'draft' and new.status not in ('published', 'cancelled') then
    raise exception 'Draft requests can only be published or cancelled' using errcode = 'P0001';
  end if;
  if old.status = 'published' and new.status not in ('paused', 'expired', 'completed', 'cancelled') then
    raise exception 'Invalid request transition % -> %', old.status, new.status using errcode = 'P0001';
  end if;
  if old.status = 'paused' and new.status not in ('published', 'expired', 'completed', 'cancelled') then
    raise exception 'Invalid request transition % -> %', old.status, new.status using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists trg_connections_request_lifecycle on public.connections_requests;
create trigger trg_connections_request_lifecycle before update of status on public.connections_requests
  for each row execute function public.connections_request_lifecycle();

create table if not exists public.connections_request_interests (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.connections_requests(id) on delete cascade,
  submitter_user_id uuid not null references public.profiles(id) on delete cascade,
  message text not null default '' check (char_length(message) <= 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'saved_for_later', 'withdrawn', 'expired', 'blocked')),
  match_id uuid references public.connections_matches(id) on delete set null,
  reopened_by_owner boolean not null default false,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '30 days')
);
-- One ACTIVE submission per user per request (declined/withdrawn/expired may re-submit only after owner reopen).
create unique index if not exists uq_connections_interest_active on public.connections_request_interests (request_id, submitter_user_id)
  where status in ('pending', 'accepted', 'saved_for_later');
create index if not exists idx_connections_interest_request on public.connections_request_interests (request_id, status, created_at desc);
create index if not exists idx_connections_interest_submitter on public.connections_request_interests (submitter_user_id, created_at desc);

-- 4. Introductions (double consent) --------------------------------------------------------
create table if not exists public.connections_introductions (
  id uuid primary key default gen_random_uuid(),
  referrer_user_id uuid not null references public.profiles(id) on delete cascade,
  context text not null check (context in ('love', 'friends', 'nikah')),
  participant_a uuid not null references public.profiles(id) on delete cascade,
  participant_b uuid not null references public.profiles(id) on delete cascade,
  note text not null check (char_length(btrim(note)) between 3 and 400),
  a_status text not null default 'pending' check (a_status in ('pending', 'accepted', 'declined')),
  b_status text not null default 'pending' check (b_status in ('pending', 'accepted', 'declined')),
  status text not null default 'pending' check (status in ('pending', 'connected', 'declined', 'expired', 'revoked')),
  match_id uuid references public.connections_matches(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '14 days'),
  check (participant_a <> participant_b),
  check (referrer_user_id <> participant_a and referrer_user_id <> participant_b)
);
create unique index if not exists uq_connections_intro_pair_open on public.connections_introductions
  (least(participant_a, participant_b), greatest(participant_a, participant_b), context) where status = 'pending';
create index if not exists idx_connections_intro_referrer on public.connections_introductions (referrer_user_id, created_at desc);
create index if not exists idx_connections_intro_a on public.connections_introductions (participant_a) where status = 'pending';
create index if not exists idx_connections_intro_b on public.connections_introductions (participant_b) where status = 'pending';

-- 5. Nikah Wali (scopes can NEVER include reading private messages) -----------------------------------
create table if not exists public.connections_wali_links (
  id uuid primary key default gen_random_uuid(),
  member_user_id uuid not null references public.profiles(id) on delete cascade,
  wali_user_id uuid references public.profiles(id) on delete set null,
  wali_name text not null check (char_length(btrim(wali_name)) between 2 and 60),
  wali_relationship text not null default '',
  invite_token_hash text not null,
  scopes text[] not null default '{}'::text[],
  status text not null default 'pending' check (status in ('pending', 'active', 'revoked', 'declined', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  revoked_at timestamptz,
  constraint connections_wali_scopes_allowed check (
    scopes <@ array['view_approved_profiles', 'review_nikah_requests', 'receive_match_milestones', 'participate_family_intro_thread']::text[]
  )
);
create unique index if not exists uq_connections_wali_token on public.connections_wali_links (invite_token_hash);
create unique index if not exists uq_connections_wali_one_live on public.connections_wali_links (member_user_id) where status in ('pending', 'active');

create table if not exists public.connections_wali_audit (
  id uuid primary key default gen_random_uuid(),
  wali_link_id uuid not null references public.connections_wali_links(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  summary text not null default '',
  created_at timestamptz not null default now()
);
create or replace function public.connections_wali_audit_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'connections_wali_audit is append-only' using errcode = '42501';
end;
$$;
drop trigger if exists trg_connections_wali_audit_immutable on public.connections_wali_audit;
create trigger trg_connections_wali_audit_immutable before update or delete on public.connections_wali_audit
  for each row execute function public.connections_wali_audit_immutable();

-- 6. Friends activities (RSVP list; group_ref is a nullable boundary for a future Groups system) ----------
create table if not exists public.connections_activities (
  id uuid primary key default gen_random_uuid(),
  host_user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  category text not null,
  description text not null default '' check (char_length(description) <= 1000),
  country_code text not null default '',
  state_region text not null default '',
  city text not null default '',
  locality text not null default '',
  starts_at timestamptz,
  audience text not null default 'any' check (audience in ('men', 'women', 'any')),
  max_participants smallint not null default 6 check (max_participants between 2 and 100),
  status text not null default 'open' check (status in ('open', 'full', 'cancelled', 'completed')),
  group_ref text,
  created_at timestamptz not null default now()
);
create index if not exists idx_connections_activities_feed on public.connections_activities (country_code, city, starts_at) where status in ('open', 'full');

create table if not exists public.connections_activity_rsvps (
  activity_id uuid not null references public.connections_activities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (activity_id, user_id)
);

-- 7. Reports + rate-limit ledger -------------------------------------------------------------------
create table if not exists public.connections_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid not null references public.profiles(id) on delete cascade,
  target_user_id uuid references public.profiles(id) on delete set null,
  target_type text not null check (target_type in ('profile', 'request', 'introduction', 'media', 'message', 'activity')),
  target_id text not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 120),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'under_review', 'resolved', 'dismissed')),
  handled_by uuid references public.profiles(id) on delete set null,
  resolution text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists idx_connections_reports_queue on public.connections_reports (created_at) where status in ('open', 'under_review');

create table if not exists public.connections_rate_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_connections_rate_lookup on public.connections_rate_events (user_id, action, created_at desc);

-- 8. Platform notification kind --------------------------------------------------------------------------
do $$
begin
  alter table public.trc_notifications drop constraint if exists trc_notifications_kind_check;
  alter table public.trc_notifications
    add constraint trc_notifications_kind_check check (kind in (
      'gift_received', 'comment', 'like', 'vote', 'follow', 'entry_featured', 'campaign_reward', 'competition_status',
      'live_alert', 'raffle_result', 'arena_result', 'sponsor_message', 'communication', 'milestone', 'dm_request',
      'dm_accepted', 'sticker_pack_gift', 'challenge_invite', 'level_up', 'gifter_tier_up', 'box_game_winner',
      'p2p_trade', 'connections'
    ));
end $$;

-- 9. DM bridge: access_mode 'connections' is authorised ONLY while an active match exists ------------------
do $$
begin
  alter table public.dm_threads drop constraint if exists dm_threads_access_mode_chk;
  alter table public.dm_threads
    add constraint dm_threads_access_mode_chk check (access_mode in ('protected_role', 'earned_stage', 'paid_timed', 'paid_permanent', 'connections'));
end $$;

create or replace function private.connections_pair_has_active_match(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.connections_matches m
    where m.user_a = least(p_a, p_b) and m.user_b = greatest(p_a, p_b) and m.status = 'active'
  );
$$;
revoke execute on function private.connections_pair_has_active_match(uuid, uuid) from public, anon;
grant execute on function private.connections_pair_has_active_match(uuid, uuid) to authenticated, service_role;

create or replace function private.can_send_dm_in_thread(
  p_thread_id uuid,
  p_sender_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_t public.dm_threads%rowtype;
begin
  if p_thread_id is null or p_sender_id is null then
    return false;
  end if;

  select * into v_t from public.dm_threads where id = p_thread_id;
  if not found then
    return false;
  end if;

  if p_sender_id <> v_t.founder_id and p_sender_id <> v_t.counterpart_id then
    return false;
  end if;

  if v_t.thread_kind = 'protected_tier' then
    return private.can_dm_pair(v_t.founder_id, v_t.counterpart_id, v_t.affiliate_id);
  end if;

  if not private.can_member_dm_pair(v_t.founder_id, v_t.counterpart_id) then
    return false;
  end if;

  if v_t.request_status <> 'accepted' then
    return false;
  end if;

  if v_t.access_mode = 'connections' then
    -- Revoked the moment the Connections match is unmatched or blocked.
    return private.connections_pair_has_active_match(v_t.founder_id, v_t.counterpart_id);
  end if;

  if v_t.access_mode in ('earned_stage', 'paid_permanent') then
    return true;
  end if;

  if v_t.access_mode = 'paid_timed' then
    return v_t.access_expires_at is not null and v_t.access_expires_at > now();
  end if;

  return false;
end;
$$;
revoke execute on function private.can_send_dm_in_thread(uuid, uuid) from public, anon;
grant execute on function private.can_send_dm_in_thread(uuid, uuid) to authenticated, service_role;

-- No picture / video swaps inside Connections conversations (text, emoji and TRC stickers only).
create or replace function public.connections_block_media_swaps()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_mode text;
begin
  select access_mode into v_mode from public.dm_threads where id = new.thread_id;
  if v_mode = 'connections' then
    if (new.metadata ? 'attachment_urls') or (new.metadata ? 'attachment_type')
       or new.body ~* '\[trc-(img|vid)[:\]]' then
      raise exception 'Pictures and videos cannot be shared in Connections conversations' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_connections_block_media_swaps on public.dm_messages;
create trigger trg_connections_block_media_swaps before insert on public.dm_messages
  for each row execute function public.connections_block_media_swaps();

-- A platform block immediately ends every Connections match and photo reveal between the pair.
create or replace function public.connections_on_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.connections_matches
    set status = 'unmatched', unmatched_at = now(), unmatched_by = new.blocker_user_id
    where user_a = least(new.blocker_user_id, new.blocked_user_id)
      and user_b = greatest(new.blocker_user_id, new.blocked_user_id)
      and status = 'active';
  update public.connections_photo_permissions
    set revoked_at = now()
    where revoked_at is null
      and ((owner_user_id = new.blocker_user_id and grantee_user_id = new.blocked_user_id)
        or (owner_user_id = new.blocked_user_id and grantee_user_id = new.blocker_user_id));
  update public.connections_request_interests i
    set status = 'blocked', reviewed_at = now()
    from public.connections_requests r
    where i.request_id = r.id and i.status in ('pending', 'saved_for_later')
      and ((r.owner_user_id = new.blocker_user_id and i.submitter_user_id = new.blocked_user_id)
        or (r.owner_user_id = new.blocked_user_id and i.submitter_user_id = new.blocker_user_id));
  update public.connections_introductions
    set status = 'revoked', updated_at = now()
    where status = 'pending'
      and ((participant_a = new.blocker_user_id and participant_b = new.blocked_user_id)
        or (participant_a = new.blocked_user_id and participant_b = new.blocker_user_id));
  update public.connections_chat_challenges c
    set status = 'cancelled', responded_at = now()
    from public.connections_matches m
    where c.match_id = m.id and c.status = 'proposed'
      and m.user_a = least(new.blocker_user_id, new.blocked_user_id)
      and m.user_b = greatest(new.blocker_user_id, new.blocked_user_id);
  return new;
end;
$$;
drop trigger if exists trg_connections_on_block on public.trc_dm_blocks;
create trigger trg_connections_on_block after insert on public.trc_dm_blocks
  for each row execute function public.connections_on_block();

-- 10. Transactional RPCs (service role only) ------------------------------------------------------------

create or replace function public.connections_pair_blocked(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trc_dm_blocks b
    where (b.blocker_user_id = p_a and b.blocked_user_id = p_b) or (b.blocker_user_id = p_b and b.blocked_user_id = p_a)
  );
$$;

-- Idempotent match upsert. Re-activates an unmatched pair only when a NEW consenting action created it.
create or replace function public.connections_ensure_match(
  p_a uuid, p_b uuid, p_pillar text, p_origin_type text, p_origin_ref text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ua uuid := least(p_a, p_b);
  v_ub uuid := greatest(p_a, p_b);
  v_id uuid;
begin
  if public.connections_pair_blocked(p_a, p_b) then
    raise exception 'Blocked' using errcode = '42501';
  end if;
  insert into public.connections_matches (user_a, user_b, pillar, origin_type, origin_ref)
  values (v_ua, v_ub, p_pillar, p_origin_type, p_origin_ref)
  on conflict (user_a, user_b, pillar) do update
    set status = 'active', unmatched_at = null, unmatched_by = null,
        origin_type = excluded.origin_type, origin_ref = excluded.origin_ref
    where public.connections_matches.status = 'unmatched'
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.connections_matches where user_a = v_ua and user_b = v_ub and pillar = p_pillar;
  end if;
  return v_id;
end;
$$;

-- Opens (or re-uses) the single DM thread for a pair. REQUIRES an active Connections match and no block.
create or replace function public.trc_connections_open_thread(p_user_a uuid, p_user_b uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a uuid := least(p_user_a, p_user_b);
  v_b uuid := greatest(p_user_a, p_user_b);
  v_t public.dm_threads%rowtype;
  v_tid uuid;
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if not private.connections_pair_has_active_match(v_a, v_b) then
    raise exception 'No active Connections match authorises this conversation' using errcode = '42501';
  end if;
  if public.connections_pair_blocked(v_a, v_b) then
    raise exception 'Blocked' using errcode = '42501';
  end if;

  perform set_config('trc.dm_rpc', '1', true);
  perform pg_advisory_xact_lock(hashtext('connections_thread:' || v_a::text || v_b::text));

  select * into v_t from public.dm_threads where founder_id = v_a and counterpart_id = v_b for update;
  if not found then
    insert into public.dm_threads (
      founder_id, counterpart_id, subject, thread_kind, request_status, requester_user_id, recipient_user_id,
      access_mode, accepted_at, last_message_preview, last_message_at
    ) values (
      v_a, v_b, 'Connections Chat', 'member_social', 'accepted', v_a, v_b, 'connections', now(), '', now()
    ) returning id into v_tid;
  else
    if v_t.thread_kind <> 'member_social' then
      raise exception 'Protected leadership channel cannot be converted' using errcode = '42501';
    end if;
    v_tid := v_t.id;
    if v_t.request_status <> 'accepted' then
      update public.dm_threads
        set request_status = 'accepted', access_mode = 'connections', accepted_at = now(), declined_at = null,
            access_expires_at = null
        where id = v_tid;
    end if;
  end if;

  update public.connections_matches
    set thread_id = v_tid
    where user_a = v_a and user_b = v_b and status = 'active' and thread_id is distinct from v_tid;
  return v_tid;
end;
$$;

-- Mutual like: serialised per pair so two simultaneous likes can never both miss each other or double-create.
create or replace function public.connections_record_reaction(
  p_actor uuid, p_target uuid, p_pillar text, p_kind text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match uuid;
  v_origin text;
begin
  if p_actor = p_target then raise exception 'Invalid target' using errcode = '22023'; end if;
  if p_kind not in ('like', 'pass') then raise exception 'Invalid kind' using errcode = '22023'; end if;
  if public.connections_pair_blocked(p_actor, p_target) then
    raise exception 'Blocked' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('connections_pair:' || least(p_actor, p_target)::text || greatest(p_actor, p_target)::text));

  insert into public.connections_reactions (actor_user_id, target_user_id, pillar, kind)
  values (p_actor, p_target, p_pillar, p_kind)
  on conflict (actor_user_id, target_user_id, pillar) do update set kind = excluded.kind, created_at = now();

  if p_kind = 'like' and exists (
    select 1 from public.connections_reactions r
    where r.actor_user_id = p_target and r.target_user_id = p_actor and r.pillar = p_pillar and r.kind = 'like'
  ) then
    v_origin := case p_pillar when 'love' then 'love_like' when 'friends' then 'friends_like' else 'nikah_like' end;
    v_match := public.connections_ensure_match(p_actor, p_target, p_pillar, v_origin, null);
    return jsonb_build_object('matched', true, 'match_id', v_match);
  end if;
  return jsonb_build_object('matched', false, 'match_id', null);
end;
$$;

-- Owner decision on an interest submission. Accept is a compare-and-set + match creation in one transaction,
-- so repeated or concurrent accepts are idempotent (same match, no duplicates).
create or replace function public.connections_decide_interest(
  p_interest uuid, p_owner uuid, p_decision text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i public.connections_request_interests%rowtype;
  v_r public.connections_requests%rowtype;
  v_match uuid;
begin
  if p_decision not in ('accepted', 'declined', 'saved_for_later') then
    raise exception 'Invalid decision' using errcode = '22023';
  end if;
  select * into v_i from public.connections_request_interests where id = p_interest for update;
  if not found then raise exception 'Submission not found' using errcode = 'P0002'; end if;
  select * into v_r from public.connections_requests where id = v_i.request_id;
  if v_r.owner_user_id <> p_owner then
    raise exception 'Only the request owner may review submissions' using errcode = '42501';
  end if;
  if public.connections_pair_blocked(v_r.owner_user_id, v_i.submitter_user_id) then
    raise exception 'Blocked' using errcode = '42501';
  end if;

  if v_i.status = p_decision then
    return jsonb_build_object('status', v_i.status, 'match_id', v_i.match_id, 'idempotent', true);
  end if;
  if v_i.status in ('withdrawn', 'expired', 'blocked') then
    raise exception 'Submission is % and can no longer be reviewed', v_i.status using errcode = 'P0001';
  end if;
  if v_i.status = 'accepted' then
    return jsonb_build_object('status', v_i.status, 'match_id', v_i.match_id, 'idempotent', true);
  end if;
  if v_r.status not in ('published', 'paused') and p_decision = 'accepted' then
    raise exception 'Request is not open' using errcode = 'P0001';
  end if;

  if p_decision = 'accepted' then
    v_match := public.connections_ensure_match(v_r.owner_user_id, v_i.submitter_user_id, v_r.pillar, 'request_accepted', v_i.id::text);
  end if;
  update public.connections_request_interests
    set status = p_decision, reviewed_at = now(), match_id = coalesce(v_match, match_id)
    where id = p_interest;
  return jsonb_build_object('status', p_decision, 'match_id', v_match, 'idempotent', false);
end;
$$;

-- Introduction response. A match exists ONLY once BOTH participants have accepted. The referrer is never added.
create or replace function public.connections_respond_introduction(
  p_intro uuid, p_user uuid, p_accept boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i public.connections_introductions%rowtype;
  v_a text;
  v_b text;
  v_match uuid;
  v_status text;
begin
  select * into v_i from public.connections_introductions where id = p_intro for update;
  if not found then raise exception 'Introduction not found' using errcode = 'P0002'; end if;
  if p_user <> v_i.participant_a and p_user <> v_i.participant_b then
    raise exception 'Not a participant' using errcode = '42501';
  end if;
  if v_i.status <> 'pending' then
    return jsonb_build_object('status', v_i.status, 'match_id', v_i.match_id, 'idempotent', true);
  end if;
  if v_i.expires_at < now() then
    update public.connections_introductions set status = 'expired', updated_at = now() where id = p_intro;
    return jsonb_build_object('status', 'expired', 'match_id', null, 'idempotent', false);
  end if;
  if public.connections_pair_blocked(v_i.participant_a, v_i.participant_b) then
    raise exception 'Blocked' using errcode = '42501';
  end if;

  v_a := v_i.a_status;
  v_b := v_i.b_status;
  if p_user = v_i.participant_a then
    if v_a <> 'pending' then
      return jsonb_build_object('status', v_i.status, 'match_id', v_i.match_id, 'idempotent', true);
    end if;
    v_a := case when p_accept then 'accepted' else 'declined' end;
  else
    if v_b <> 'pending' then
      return jsonb_build_object('status', v_i.status, 'match_id', v_i.match_id, 'idempotent', true);
    end if;
    v_b := case when p_accept then 'accepted' else 'declined' end;
  end if;

  v_status := 'pending';
  if v_a = 'declined' or v_b = 'declined' then
    v_status := 'declined';
  elsif v_a = 'accepted' and v_b = 'accepted' then
    v_status := 'connected';
    v_match := public.connections_ensure_match(v_i.participant_a, v_i.participant_b, v_i.context, 'introduction_accepted', v_i.id::text);
  end if;

  update public.connections_introductions
    set a_status = v_a, b_status = v_b, status = v_status, match_id = v_match, updated_at = now()
    where id = p_intro;
  return jsonb_build_object('status', v_status, 'match_id', v_match, 'idempotent', false);
end;
$$;

-- 11. Lock everything to the service role -----------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'connections_reactions', 'connections_saved_profiles', 'connections_profile_views', 'connections_matches',
    'connections_chat_whatsapp', 'connections_chat_challenges', 'connections_requests', 'connections_request_interests',
    'connections_introductions', 'connections_wali_links', 'connections_wali_audit', 'connections_activities',
    'connections_activity_rsvps', 'connections_reports', 'connections_rate_events'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_deny_all', t);
    execute format('create policy %I on public.%I for all to authenticated using (false) with check (false)', t || '_deny_all', t);
  end loop;
end $$;

revoke all on function public.connections_ensure_match(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.trc_connections_open_thread(uuid, uuid) from public, anon, authenticated;
revoke all on function public.connections_record_reaction(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.connections_decide_interest(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.connections_respond_introduction(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.connections_pair_blocked(uuid, uuid) from public, anon, authenticated;
grant execute on function public.connections_ensure_match(uuid, uuid, text, text, text) to service_role;
grant execute on function public.trc_connections_open_thread(uuid, uuid) to service_role;
grant execute on function public.connections_record_reaction(uuid, uuid, text, text) to service_role;
grant execute on function public.connections_decide_interest(uuid, uuid, text) to service_role;
grant execute on function public.connections_respond_introduction(uuid, uuid, boolean) to service_role;
grant execute on function public.connections_pair_blocked(uuid, uuid) to service_role;
