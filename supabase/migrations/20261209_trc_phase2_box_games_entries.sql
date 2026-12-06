-- ============================================================================
-- TRC Phase 2: Box Games host contexts, contestant intros, support targets,
-- feature/repost references, authoritative one-vote-per-event
-- ============================================================================

-- 1. Host context on events (canonical event identity retained)
alter table public.box_events
  add column if not exists host_page_type text,
  add column if not exists host_page_id uuid,
  add column if not exists support_target_coins numeric(24,4),
  add column if not exists winner_rule text not null default 'votes'
    check (winner_rule in ('votes', 'support_target', 'votes_and_target', 'manual'));

update public.box_events
set host_page_type = case
      when affiliate_id is not null then 'affiliate'
      else 'main'
    end,
    host_page_id = coalesce(affiliate_id, created_by)
where host_page_type is null;

alter table public.box_events
  alter column host_page_type set default 'main';

do $$
begin
  alter table public.box_events
    add constraint box_events_host_page_type_chk
    check (host_page_type in ('main', 'affiliate', 'gifter', 'sponsor'));
exception when duplicate_object then null;
end $$;

create index if not exists idx_box_events_host
  on public.box_events (host_page_type, host_page_id);

-- 2. Contestant introduction fields on applications
alter table public.box_applications
  add column if not exists intro_mode text not null default 'photo_text'
    check (intro_mode in ('video', 'photo_text')),
  add column if not exists intro_text text,
  add column if not exists intro_photo_url text,
  add column if not exists intro_video_url text,
  add column if not exists intro_video_duration_seconds numeric(10,2),
  add column if not exists intro_thumbnail_url text,
  add column if not exists support_target_coins numeric(24,4),
  add column if not exists support_trc_coins numeric(24,4) not null default 0,
  add column if not exists support_tiktok_coins numeric(24,4) not null default 0,
  add column if not exists beneficiary_profile_id uuid references public.profiles(id) on delete set null;

-- Backfill: media_url + pitch into intro fields; beneficiary = applicant
update public.box_applications
set intro_text = coalesce(intro_text, pitch_note),
    intro_photo_url = coalesce(
      intro_photo_url,
      case when media_url is not null and media_url !~* '\.(mp4|webm|mov)(\?|$)' then media_url else null end
    ),
    intro_video_url = coalesce(
      intro_video_url,
      case when media_url is not null and media_url ~* '\.(mp4|webm|mov)(\?|$)' then media_url else null end
    ),
    intro_mode = case
      when coalesce(intro_video_url, media_url) ~* '\.(mp4|webm|mov)(\?|$)' then 'video'
      else 'photo_text'
    end,
    beneficiary_profile_id = coalesce(beneficiary_profile_id, user_id)
where true;

do $$
begin
  alter table public.box_applications
    add constraint box_applications_event_user_uidx unique (event_id, user_id);
exception when duplicate_object then null;
when unique_violation then null;
end $$;

-- 3. Feature / repost references (no duplicated contestant)
create table if not exists public.box_entry_features (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.box_events(id) on delete cascade,
  application_id uuid not null references public.box_applications(id) on delete cascade,
  host_page_type text not null check (host_page_type in ('main', 'affiliate', 'gifter', 'sponsor')),
  host_page_id uuid not null,
  featured_by_user_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (application_id, host_page_type, host_page_id)
);

create index if not exists idx_box_entry_features_host
  on public.box_entry_features (host_page_type, host_page_id);

create index if not exists idx_box_entry_features_event
  on public.box_entry_features (event_id);

alter table public.box_entry_features enable row level security;

drop policy if exists box_entry_features_select on public.box_entry_features;
create policy box_entry_features_select on public.box_entry_features
  for select to authenticated, anon using (true);

grant select on public.box_entry_features to authenticated, anon;
grant all on public.box_entry_features to service_role;

-- 4. Support attribution (TRC gifts vs TikTok coin counts — separate)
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

create index if not exists idx_box_support_events_app
  on public.box_support_events (application_id);

alter table public.box_support_events enable row level security;
drop policy if exists box_support_events_select on public.box_support_events;
create policy box_support_events_select on public.box_support_events
  for select to authenticated, anon using (true);
grant select on public.box_support_events to authenticated, anon;
grant all on public.box_support_events to service_role;

-- 5. Voting integrity: unique (event_id, voter_id)
do $$
begin
  -- Normalize column name if an older voter_user_id exists
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'box_votes' and column_name = 'voter_user_id'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'box_votes' and column_name = 'voter_id'
  ) then
    alter table public.box_votes rename column voter_user_id to voter_id;
  end if;
exception when others then null;
end $$;

create unique index if not exists box_votes_event_voter_uidx
  on public.box_votes (event_id, voter_id);

alter table public.box_votes enable row level security;

drop policy if exists box_votes_select on public.box_votes;
create policy box_votes_select on public.box_votes
  for select to authenticated, anon using (true);

-- Revoke insecure direct inserts from authenticated (RPC only)
drop policy if exists box_votes_insert on public.box_votes;
drop policy if exists box_votes_insert_own on public.box_votes;

grant select on public.box_votes to authenticated, anon;
revoke insert, update, delete on public.box_votes from authenticated, anon;
grant all on public.box_votes to service_role;

-- Authoritative vote RPC
create or replace function public.trc_box_cast_vote(
  p_event_id uuid,
  p_application_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.box_events%rowtype;
  v_app public.box_applications%rowtype;
  v_vote_id uuid;
  v_existing uuid;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;

  select * into v_event from public.box_events where id = p_event_id for update;
  if not found then
    raise exception 'event not found';
  end if;

  if v_event.status not in ('open', 'live', 'voting') then
    raise exception 'voting is closed for this event';
  end if;

  select * into v_app
  from public.box_applications
  where id = p_application_id and event_id = p_event_id
  for update;
  if not found then
    raise exception 'contestant entry not found';
  end if;

  if v_app.status not in ('approved', 'finalist', 'winner') then
    raise exception 'contestant is not eligible for votes';
  end if;

  select id into v_existing
  from public.box_votes
  where event_id = p_event_id and voter_id = v_uid;

  if v_existing is not null then
    -- Idempotent retry for same contestant; reject switch
    if exists (
      select 1 from public.box_votes
      where id = v_existing and application_id = p_application_id
    ) then
      return jsonb_build_object(
        'vote_id', v_existing,
        'event_id', p_event_id,
        'application_id', p_application_id,
        'idempotent', true
      );
    end if;
    raise exception 'already voted in this Box Game';
  end if;

  insert into public.box_votes (event_id, application_id, voter_id)
  values (p_event_id, p_application_id, v_uid)
  returning id into v_vote_id;

  update public.box_applications
  set votes_count = coalesce(votes_count, 0) + 1
  where id = p_application_id;

  return jsonb_build_object(
    'vote_id', v_vote_id,
    'event_id', p_event_id,
    'application_id', p_application_id,
    'idempotent', false
  );
exception
  when unique_violation then
    raise exception 'already voted in this Box Game';
end;
$$;

revoke all on function public.trc_box_cast_vote(uuid, uuid) from public, anon;
grant execute on function public.trc_box_cast_vote(uuid, uuid) to authenticated;

-- Feature an existing entry on a host page
create or replace function public.trc_box_feature_entry(
  p_application_id uuid,
  p_host_page_type text,
  p_host_page_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_app public.box_applications%rowtype;
  v_event public.box_events%rowtype;
  v_id uuid;
  v_allowed boolean := false;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if p_host_page_type not in ('main', 'affiliate', 'gifter', 'sponsor') then
    raise exception 'invalid host page type';
  end if;

  select * into v_app from public.box_applications where id = p_application_id;
  if not found then raise exception 'entry not found'; end if;
  select * into v_event from public.box_events where id = v_app.event_id;
  if not found then raise exception 'event not found'; end if;

  if p_host_page_type = 'main' then
    select private.is_staff() into v_allowed;
  elsif p_host_page_type = 'affiliate' then
    select private.is_affiliate_staff(p_host_page_id) into v_allowed;
  elsif p_host_page_type = 'gifter' then
    v_allowed := exists (
      select 1 from public.profiles p
      where p.id = v_uid and p.id = p_host_page_id and p.role = 'gifter'
    ) or private.is_staff();
  elsif p_host_page_type = 'sponsor' then
    v_allowed := private.is_staff() or exists (
      select 1 from public.profiles p
      where p.id = v_uid and p.id = p_host_page_id and p.role = 'partner'
    );
  end if;

  if not coalesce(v_allowed, false) then
    raise exception 'not authorised to feature on this page';
  end if;

  insert into public.box_entry_features (
    event_id, application_id, host_page_type, host_page_id, featured_by_user_id
  )
  values (
    v_event.id, v_app.id, p_host_page_type, p_host_page_id, v_uid
  )
  on conflict (application_id, host_page_type, host_page_id) do update
    set featured_by_user_id = excluded.featured_by_user_id
  returning id into v_id;

  return jsonb_build_object(
    'feature_id', v_id,
    'event_id', v_event.id,
    'application_id', v_app.id,
    'host_page_type', p_host_page_type,
    'host_page_id', p_host_page_id,
    'beneficiary_profile_id', coalesce(v_app.beneficiary_profile_id, v_app.user_id)
  );
end;
$$;

revoke all on function public.trc_box_feature_entry(uuid, text, uuid) from public, anon;
grant execute on function public.trc_box_feature_entry(uuid, text, uuid) to authenticated;

-- Submit / update contestant intro with media rules
create or replace function public.trc_box_submit_entry(
  p_event_id uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.box_events%rowtype;
  v_mode text := coalesce(p_payload->>'intro_mode', 'photo_text');
  v_text text := nullif(trim(coalesce(p_payload->>'intro_text', p_payload->>'pitch_note', '')), '');
  v_photo text := nullif(p_payload->>'intro_photo_url', '');
  v_video text := nullif(p_payload->>'intro_video_url', '');
  v_thumb text := nullif(p_payload->>'intro_thumbnail_url', '');
  v_duration numeric := nullif(p_payload->>'intro_video_duration_seconds', '')::numeric;
  v_id uuid;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  select * into v_event from public.box_events where id = p_event_id;
  if not found then raise exception 'event not found'; end if;
  if v_event.status not in ('open', 'live') then
    raise exception 'entries are closed';
  end if;

  if v_mode = 'video' then
    if v_video is null then raise exception 'video introduction required for video mode'; end if;
    if v_duration is null or v_duration < 30 or v_duration > 60 then
      raise exception 'intro video must be between 30 and 60 seconds';
    end if;
  elsif v_mode = 'photo_text' then
    if v_photo is null and v_text is null then
      raise exception 'photograph or written introduction required';
    end if;
    v_video := null;
    v_duration := null;
  else
    raise exception 'invalid intro mode';
  end if;

  insert into public.box_applications (
    event_id, user_id, full_name, tiktok_handle, representing_group,
    pitch_note, media_url, intro_mode, intro_text, intro_photo_url,
    intro_video_url, intro_video_duration_seconds, intro_thumbnail_url,
    qa_responses, status, beneficiary_profile_id, support_target_coins
  )
  values (
    p_event_id,
    v_uid,
    coalesce(nullif(p_payload->>'full_name', ''), (select display_name from public.profiles where id = v_uid)),
    coalesce(nullif(p_payload->>'tiktok_handle', ''), ''),
    nullif(p_payload->>'representing_group', ''),
    v_text,
    coalesce(v_video, v_photo),
    v_mode,
    v_text,
    v_photo,
    v_video,
    v_duration,
    v_thumb,
    coalesce(p_payload->'qa_responses', '[]'::jsonb),
    'pending',
    v_uid,
    nullif(p_payload->>'support_target_coins', '')::numeric
  )
  on conflict (event_id, user_id) do update set
    full_name = excluded.full_name,
    tiktok_handle = excluded.tiktok_handle,
    representing_group = excluded.representing_group,
    pitch_note = excluded.pitch_note,
    media_url = excluded.media_url,
    intro_mode = excluded.intro_mode,
    intro_text = excluded.intro_text,
    intro_photo_url = excluded.intro_photo_url,
    intro_video_url = excluded.intro_video_url,
    intro_video_duration_seconds = excluded.intro_video_duration_seconds,
    intro_thumbnail_url = excluded.intro_thumbnail_url,
    qa_responses = excluded.qa_responses,
    support_target_coins = excluded.support_target_coins
  where public.box_applications.status = 'pending'
  returning id into v_id;

  return jsonb_build_object('application_id', v_id, 'event_id', p_event_id, 'intro_mode', v_mode);
end;
$$;

revoke all on function public.trc_box_submit_entry(uuid, jsonb) from public, anon;
grant execute on function public.trc_box_submit_entry(uuid, jsonb) to authenticated;
