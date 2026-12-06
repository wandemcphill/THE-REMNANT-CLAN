-- ============================================================================
-- TRC Phase 3: Idempotent notifications + shared interaction contracts
-- Likes/comments remain on posts; vote/follow/gift stay separate actions.
-- ============================================================================

create table if not exists public.trc_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references public.profiles(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in (
    'gift_received',
    'comment',
    'like',
    'vote',
    'follow',
    'entry_featured',
    'campaign_reward',
    'competition_status'
  )),
  title text not null,
  body text,
  context_type text,
  context_id uuid,
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (idempotency_key)
);

create index if not exists idx_trc_notifications_recipient
  on public.trc_notifications (recipient_user_id, created_at desc);

alter table public.trc_notifications enable row level security;

drop policy if exists trc_notifications_select_own on public.trc_notifications;
create policy trc_notifications_select_own on public.trc_notifications
  for select to authenticated
  using (recipient_user_id = auth.uid());

drop policy if exists trc_notifications_update_own on public.trc_notifications;
create policy trc_notifications_update_own on public.trc_notifications
  for update to authenticated
  using (recipient_user_id = auth.uid())
  with check (recipient_user_id = auth.uid());

grant select, update on public.trc_notifications to authenticated;
grant all on public.trc_notifications to service_role;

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
  v_key text := coalesce(
    nullif(p_idempotency_key, ''),
    p_kind || ':' || coalesce(p_context_type, '') || ':' || coalesce(p_context_id::text, '') || ':' || coalesce(p_actor::text, '') || ':' || p_recipient::text
  );
  v_id uuid;
begin
  if p_recipient is null then
    raise exception 'recipient required';
  end if;

  insert into public.trc_notifications (
    recipient_user_id, actor_user_id, kind, title, body,
    context_type, context_id, payload, idempotency_key
  )
  values (
    p_recipient, p_actor, p_kind, p_title, p_body,
    p_context_type, p_context_id, coalesce(p_payload, '{}'::jsonb), v_key
  )
  on conflict (idempotency_key) do update
    set title = excluded.title
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.trc_notify(uuid, uuid, text, text, text, text, uuid, jsonb, text) from public, anon;
grant execute on function public.trc_notify(uuid, uuid, text, text, text, text, uuid, jsonb, text) to authenticated, service_role;

-- Share events (distribution only — no money/votes)
create table if not exists public.trc_share_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.profiles(id) on delete set null,
  content_type text not null,
  content_id uuid not null,
  page_context text,
  page_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_share_events_content
  on public.trc_share_events (content_type, content_id);

alter table public.trc_share_events enable row level security;
drop policy if exists trc_share_events_insert_own on public.trc_share_events;
create policy trc_share_events_insert_own on public.trc_share_events
  for insert to authenticated
  with check (actor_user_id = auth.uid());
drop policy if exists trc_share_events_select on public.trc_share_events;
create policy trc_share_events_select on public.trc_share_events
  for select to authenticated, anon using (true);
grant select, insert on public.trc_share_events to authenticated;
grant select on public.trc_share_events to anon;
grant all on public.trc_share_events to service_role;

-- Notify on follow (optional pages only)
create or replace function private.trg_notify_on_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  if new.target_type = 'platform' then
    return new;
  end if;

  if new.target_type in ('gifter', 'sponsor', 'member') then
    v_owner := new.target_id;
  elsif new.target_type = 'affiliate' then
    select owner_id into v_owner from public.affiliate_communities where id = new.target_id;
  end if;

  if v_owner is not null and v_owner is distinct from new.follower_user_id then
    perform public.trc_notify(
      v_owner,
      new.follower_user_id,
      'follow',
      'New follower',
      'Someone followed your page',
      'trc_page_follows',
      new.id,
      jsonb_build_object('target_type', new.target_type, 'target_id', new.target_id),
      'follow:' || new.id::text
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_on_follow on public.trc_page_follows;
create trigger trg_notify_on_follow
  after insert on public.trc_page_follows
  for each row execute function private.trg_notify_on_follow();

-- Notify contestant when featured
create or replace function private.trg_notify_on_feature()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contestant uuid;
begin
  select coalesce(beneficiary_profile_id, user_id) into v_contestant
  from public.box_applications where id = new.application_id;

  if v_contestant is not null then
    perform public.trc_notify(
      v_contestant,
      new.featured_by_user_id,
      'entry_featured',
      'Your Box Game entry was featured',
      'A host featured your contestant entry',
      'box_entry_features',
      new.id,
      jsonb_build_object(
        'event_id', new.event_id,
        'application_id', new.application_id,
        'host_page_type', new.host_page_type
      ),
      'feature:' || new.id::text
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_on_feature on public.box_entry_features;
create trigger trg_notify_on_feature
  after insert on public.box_entry_features
  for each row execute function private.trg_notify_on_feature();

-- Notify on vote
create or replace function private.trg_notify_on_box_vote()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contestant uuid;
begin
  select coalesce(beneficiary_profile_id, user_id) into v_contestant
  from public.box_applications where id = new.application_id;

  if v_contestant is not null and v_contestant is distinct from new.voter_id then
    perform public.trc_notify(
      v_contestant,
      new.voter_id,
      'vote',
      'New Box Game vote',
      'Someone voted for your entry',
      'box_votes',
      new.id,
      jsonb_build_object('event_id', new.event_id, 'application_id', new.application_id),
      'vote:' || new.id::text
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_on_box_vote on public.box_votes;
create trigger trg_notify_on_box_vote
  after insert on public.box_votes
  for each row execute function private.trg_notify_on_box_vote();
