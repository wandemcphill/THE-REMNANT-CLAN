-- ============================================================================
-- THE REMNANT CLAN (TRC)
-- Affiliate Autonomy ("Platform Within TRC"), Subscribable TikTok LIVE Formats,
-- Follow-for-Follow Train, Multi-Community Subscriptions, Diaspora Analytics,
-- and Strict 3-Tier Direct Messaging Rules (Anti-Poaching Enforced)
-- ============================================================================

-- 1. PROFILE GEOGRAPHY & DIASPORA ASSESSMENT FIELDS
alter table public.profiles
  add column if not exists state_of_origin text,
  add column if not exists residence_state text;

create index if not exists idx_profiles_country
  on public.profiles (country)
  where country is not null;

create index if not exists idx_profiles_state_of_origin
  on public.profiles (state_of_origin)
  where state_of_origin is not null;

-- Backfill seeded accounts with realistic Nigeria & Diaspora locations where missing
do $$
begin
  perform set_config('trc.trusted_rpc', '1', true);

  update public.profiles
  set country = coalesce(country, 'Nigeria'),
      city = coalesce(city, 'Lagos'),
      state_of_origin = coalesce(state_of_origin, 'Oyo')
  where username = 'mumcyimisi';

  update public.profiles
  set country = coalesce(country, 'United Kingdom'),
      city = coalesce(city, 'London'),
      state_of_origin = coalesce(state_of_origin, 'Lagos')
  where username = 'chiefmod_ade';

  update public.profiles
  set country = coalesce(country, 'Canada'),
      city = coalesce(city, 'Toronto (Ontario)'),
      state_of_origin = coalesce(state_of_origin, 'Ogun')
  where username = 'gifter_bayo';

  update public.profiles
  set country = coalesce(country, 'Nigeria'),
      city = coalesce(city, 'Lagos'),
      state_of_origin = coalesce(state_of_origin, 'Delta')
  where username = 'partner_apex';

  update public.profiles
  set country = coalesce(country, 'United Kingdom'),
      city = coalesce(city, 'Manchester'),
      state_of_origin = coalesce(state_of_origin, 'Osun')
  where username = 'affiliate_kash';

  update public.profiles
  set country = coalesce(country, 'Nigeria'),
      city = coalesce(city, 'Ibadan (Oyo)'),
      state_of_origin = coalesce(state_of_origin, 'Oyo')
  where username = 'sub_eniola';
end $$;

-- 2. SUBSCRIBABLE TIKTOK LIVE GAME FORMATS ON CLAN SETTINGS, VERIFICATIONS & AFFILIATES
alter table public.clan_settings
  add column if not exists subscribed_formats text[] not null default array[
    'rep_box_battles',
    'quiz_trivia',
    'follow_for_follow',
    'spin_and_giveaway',
    'talent_showcase',
    'prayer_welfare_circle'
  ];

alter table public.verification_requests
  add column if not exists community_name text,
  add column if not exists subscribed_formats text[] not null default array[
    'rep_box_battles',
    'follow_for_follow'
  ];

alter table public.affiliate_communities
  add column if not exists subscribed_formats text[] not null default array[
    'rep_box_battles',
    'follow_for_follow',
    'quiz_trivia',
    'pop_the_balloon',
    'hot_seat_debate'
  ],
  add column if not exists is_live_now boolean not null default false,
  add column if not exists live_title text,
  add column if not exists live_stream_url text,
  add column if not exists tiktok_followers bigint not null default 0,
  add column if not exists tiktok_likes bigint not null default 0,
  add column if not exists tiktok_synced_at timestamptz;

create index if not exists idx_affiliate_communities_owner_id
  on public.affiliate_communities (owner_id);

-- 3. AFFILIATE MODERATORS (UNLIMITED MODERATORS, NO CHIEF MODERATOR) & COMMUNITY MEMBERS
create table if not exists public.affiliate_moderators (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliate_communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default 'Community Moderator',
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (affiliate_id, user_id)
);

create index if not exists idx_affiliate_moderators_affiliate_id
  on public.affiliate_moderators (affiliate_id);

create index if not exists idx_affiliate_moderators_user_id
  on public.affiliate_moderators (user_id);

create table if not exists public.affiliate_community_members (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliate_communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_via text not null default 'self_subscribe' check (
    joined_via in ('self_subscribe', 'affiliate_invite', 'share_link')
  ),
  member_note text,
  created_at timestamptz not null default now(),
  unique (affiliate_id, user_id)
);

create index if not exists idx_affiliate_community_members_affiliate_id
  on public.affiliate_community_members (affiliate_id);

create index if not exists idx_affiliate_community_members_user_id
  on public.affiliate_community_members (user_id);

-- Enforce completed visible profile before self-subscribing to an Affiliate Community
create or replace function private.enforce_community_member_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display text;
  v_origin text;
  v_city text;
  v_country text;
begin
  if new.joined_via <> 'affiliate_invite' then
    select display_name, state_of_origin, city, country
      into v_display, v_origin, v_city, v_country
    from public.profiles
    where id = new.user_id;

    if coalesce(btrim(v_display), '') = ''
       or coalesce(btrim(v_origin), '') = ''
       or coalesce(btrim(v_city), '') = ''
       or coalesce(btrim(v_country), '') = '' then
      raise exception 'Community members must have a complete visible profile (Display Name, State of Origin, City, and Country) before joining.';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function private.enforce_community_member_profile() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_enforce_community_member_profile') then
    create trigger trg_enforce_community_member_profile
      before insert on public.affiliate_community_members
      for each row execute function private.enforce_community_member_profile();
  end if;
end $$;

-- Security definer helpers for Affiliate ownership, moderation, and membership
create or replace function private.is_affiliate_owner(p_affiliate_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    p_affiliate_id is not null and (
      (select private.is_admin())
      or exists (
        select 1
        from public.affiliate_communities ac
        join public.profiles p on p.id = ac.owner_id
        where ac.id = p_affiliate_id
          and ac.owner_id = (select auth.uid())
          and p.role = 'affiliate'
      )
    ),
    false
  );
$$;

create or replace function private.is_affiliate_staff(p_affiliate_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    p_affiliate_id is not null and (
      (select private.is_affiliate_owner(p_affiliate_id))
      or exists (
        select 1
        from public.affiliate_moderators am
        where am.affiliate_id = p_affiliate_id
          and am.user_id = (select auth.uid())
      )
    ),
    false
  );
$$;

revoke execute on function private.is_affiliate_owner(uuid) from public, anon;
revoke execute on function private.is_affiliate_staff(uuid) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_affiliate_owner(uuid) to authenticated;
grant execute on function private.is_affiliate_staff(uuid) to authenticated;

alter table public.affiliate_moderators enable row level security;
alter table public.affiliate_community_members enable row level security;

grant select on public.affiliate_moderators, public.affiliate_community_members to anon, authenticated;
grant insert, delete on public.affiliate_moderators to authenticated;
grant insert, delete on public.affiliate_community_members to authenticated;

drop policy if exists affiliate_moderators_select on public.affiliate_moderators;
create policy affiliate_moderators_select
  on public.affiliate_moderators
  for select
  to anon, authenticated
  using (true);

drop policy if exists affiliate_moderators_write_owner on public.affiliate_moderators;
create policy affiliate_moderators_write_owner
  on public.affiliate_moderators
  for all
  to authenticated
  using ((select private.is_affiliate_owner(affiliate_id)))
  with check ((select private.is_affiliate_owner(affiliate_id)));

drop policy if exists affiliate_members_select on public.affiliate_community_members;
create policy affiliate_members_select
  on public.affiliate_community_members
  for select
  to anon, authenticated
  using (true);

drop policy if exists affiliate_members_insert on public.affiliate_community_members;
create policy affiliate_members_insert
  on public.affiliate_community_members
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    or (select private.is_affiliate_staff(affiliate_id))
  );

drop policy if exists affiliate_members_delete on public.affiliate_community_members;
create policy affiliate_members_delete
  on public.affiliate_community_members
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_affiliate_staff(affiliate_id))
  );

-- Allow Affiliate Moderators (as well as Affiliate Owners & Admins) to update Affiliate Hub operations
drop policy if exists affiliates_update_owner_or_admin on public.affiliate_communities;
create policy affiliates_update_owner_or_admin
  on public.affiliate_communities
  for update
  to authenticated
  using ((select private.is_affiliate_staff(id)))
  with check ((select private.is_affiliate_staff(id)));

-- Seed initial community membership so Kash's Affiliate hub has browsable members immediately
insert into public.affiliate_community_members (affiliate_id, user_id, joined_via, member_note)
select ac.id, p.id, 'affiliate_invite', 'Founding Community Member'
from public.affiliate_communities ac
cross join public.profiles p
where ac.slug = 'kash-box-arena'
  and p.username in ('affiliate_kash', 'sub_eniola')
on conflict (affiliate_id, user_id) do nothing;

-- 4. UPGRADED 3-TIER DIRECT MESSAGING RULES (ANTI-POACHING ENFORCED)
alter table public.dm_threads
  add column if not exists affiliate_id uuid references public.affiliate_communities(id) on delete set null;

create index if not exists idx_dm_threads_affiliate_id
  on public.dm_threads (affiliate_id)
  where affiliate_id is not null;

create or replace function private.can_dm_pair(
  p_user_a uuid,
  p_user_b uuid,
  p_affiliate_id uuid default null
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role_a public.clan_role;
  v_role_b public.clan_role;
begin
  if p_user_a is null or p_user_b is null or p_user_a = p_user_b then
    return false;
  end if;

  select role into v_role_a from public.profiles where id = p_user_a;
  select role into v_role_b from public.profiles where id = p_user_b;

  if v_role_a is null or v_role_b is null then
    return false;
  end if;

  -- STRICT ANTI-POACHING RULE:
  -- Affiliates are permanently barred from DMing TRC Gifters or Partners/Sponsors.
  if (v_role_a = 'affiliate' and v_role_b in ('gifter', 'partner'))
     or (v_role_b = 'affiliate' and v_role_a in ('gifter', 'partner')) then
    return false;
  end if;

  -- TIER 1: Mumcy Imisi <-> Leadership, Gifters, Partners, Approved Affiliates
  if (v_role_a = 'mumcy_imisi' and v_role_b in ('chief_moderator', 'moderator', 'gifter', 'partner', 'affiliate'))
     or (v_role_b = 'mumcy_imisi' and v_role_a in ('chief_moderator', 'moderator', 'gifter', 'partner', 'affiliate')) then
    return true;
  end if;

  -- Nobody else can DM Mumcy Imisi (Community Members cannot DM Mumcy Imisi)
  if v_role_a = 'mumcy_imisi' or v_role_b = 'mumcy_imisi' then
    return false;
  end if;

  -- TIER 2: Approved Affiliate <-> TRC Chief Moderators & TRC Moderators
  if (v_role_a = 'affiliate' and v_role_b in ('chief_moderator', 'moderator'))
     or (v_role_b = 'affiliate' and v_role_a in ('chief_moderator', 'moderator')) then
    return true;
  end if;

  -- TIER 3: Affiliate Community Internal DMs
  -- Community Members <-> That Affiliate Head (owner) or That Affiliate's Moderators
  -- Also Affiliate Head <-> Affiliate Moderators of that same community
  if exists (
    select 1
    from public.affiliate_communities ac
    join public.profiles owner_p on owner_p.id = ac.owner_id
    where (p_affiliate_id is null or ac.id = p_affiliate_id)
      and owner_p.role = 'affiliate'
      and (
        (
          -- User A is Affiliate Head or Affiliate Moderator of ac
          (
            ac.owner_id = p_user_a
            or exists (
              select 1 from public.affiliate_moderators am
              where am.affiliate_id = ac.id and am.user_id = p_user_a
            )
          )
          -- And User B is Affiliate Head, Affiliate Moderator, or Subscribed Community Member of ac
          and (
            ac.owner_id = p_user_b
            or exists (
              select 1 from public.affiliate_moderators am2
              where am2.affiliate_id = ac.id and am2.user_id = p_user_b
            )
            or exists (
              select 1 from public.affiliate_community_members cm
              where cm.affiliate_id = ac.id and cm.user_id = p_user_b
            )
          )
        )
        or (
          -- Symmetric: User B is Affiliate Head or Affiliate Moderator of ac
          (
            ac.owner_id = p_user_b
            or exists (
              select 1 from public.affiliate_moderators am
              where am.affiliate_id = ac.id and am.user_id = p_user_b
            )
          )
          and (
            ac.owner_id = p_user_a
            or exists (
              select 1 from public.affiliate_moderators am2
              where am2.affiliate_id = ac.id and am2.user_id = p_user_a
            )
            or exists (
              select 1 from public.affiliate_community_members cm
              where cm.affiliate_id = ac.id and cm.user_id = p_user_a
            )
          )
        )
      )
  ) then
    return true;
  end if;

  return false;
end;
$$;

revoke execute on function private.can_dm_pair(uuid, uuid, uuid) from public, anon;
grant execute on function private.can_dm_pair(uuid, uuid, uuid) to authenticated;

create or replace function private.enforce_dm_thread_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role_a public.clan_role;
  v_role_b public.clan_role;
  v_tmp uuid;
  v_matched_aff uuid;
  v_is_a_aff_lead boolean := false;
  v_is_b_aff_lead boolean := false;
begin
  select role into v_role_a from public.profiles where id = new.founder_id;
  select role into v_role_b from public.profiles where id = new.counterpart_id;

  if (v_role_a = 'affiliate' and v_role_b in ('gifter', 'partner'))
     or (v_role_b = 'affiliate' and v_role_a in ('gifter', 'partner')) then
    raise exception 'Affiliates are barred from direct messaging TRC Gifters and Corporate Sponsors/Partners.';
  end if;

  if not private.can_dm_pair(new.founder_id, new.counterpart_id, new.affiliate_id) then
    raise exception 'Direct messages are restricted to authorized TRC Leadership, Affiliate Staff, or subscribed Affiliate Community channels.';
  end if;

  -- Canonicalize (founder_id, counterpart_id) so duplicate reverse pairs cannot occur:
  -- 1. If Mumcy Imisi is in the pair, Mumcy Imisi is always founder_id
  if v_role_b = 'mumcy_imisi' then
    v_tmp := new.founder_id;
    new.founder_id := new.counterpart_id;
    new.counterpart_id := v_tmp;
    return new;
  elsif v_role_a = 'mumcy_imisi' then
    return new;
  end if;

  -- 2. If TRC Staff <-> Approved Affiliate (and no affiliate_id community context), TRC Staff is founder_id
  if new.affiliate_id is null
     and v_role_a = 'affiliate'
     and v_role_b in ('chief_moderator', 'moderator') then
    v_tmp := new.founder_id;
    new.founder_id := new.counterpart_id;
    new.counterpart_id := v_tmp;
    return new;
  elsif new.affiliate_id is null
     and v_role_b = 'affiliate'
     and v_role_a in ('chief_moderator', 'moderator') then
    return new;
  end if;

  -- 3. Affiliate Community internal channel: resolve affiliate_id if omitted and put Owner / Mod first
  if new.affiliate_id is null then
    select ac.id into v_matched_aff
    from public.affiliate_communities ac
    where (
      ac.owner_id in (new.founder_id, new.counterpart_id)
      or exists (
        select 1 from public.affiliate_moderators am
        where am.affiliate_id = ac.id and am.user_id in (new.founder_id, new.counterpart_id)
      )
    )
    and private.can_dm_pair(new.founder_id, new.counterpart_id, ac.id)
    limit 1;
    new.affiliate_id := v_matched_aff;
  end if;

  if new.affiliate_id is not null then
    -- If counterpart_id is the Affiliate Owner, swap so Affiliate Owner is founder_id
    if exists (
      select 1 from public.affiliate_communities ac
      where ac.id = new.affiliate_id and ac.owner_id = new.counterpart_id
    ) then
      v_tmp := new.founder_id;
      new.founder_id := new.counterpart_id;
      new.counterpart_id := v_tmp;
      return new;
    end if;

    select exists (
      select 1 from public.affiliate_communities ac
      where ac.id = new.affiliate_id and ac.owner_id = new.founder_id
    ) or exists (
      select 1 from public.affiliate_moderators am
      where am.affiliate_id = new.affiliate_id and am.user_id = new.founder_id
    ) into v_is_a_aff_lead;

    select exists (
      select 1 from public.affiliate_moderators am
      where am.affiliate_id = new.affiliate_id and am.user_id = new.counterpart_id
    ) into v_is_b_aff_lead;

    if not v_is_a_aff_lead and v_is_b_aff_lead then
      v_tmp := new.founder_id;
      new.founder_id := new.counterpart_id;
      new.counterpart_id := v_tmp;
      return new;
    elsif v_is_a_aff_lead and v_is_b_aff_lead and new.founder_id > new.counterpart_id then
      v_tmp := new.founder_id;
      new.founder_id := new.counterpart_id;
      new.counterpart_id := v_tmp;
      return new;
    end if;
  end if;

  return new;
end;
$$;

drop policy if exists dm_threads_insert on public.dm_threads;
create policy dm_threads_insert
  on public.dm_threads
  for insert
  to authenticated
  with check (
    ((select auth.uid()) = founder_id or (select auth.uid()) = counterpart_id)
    and (select private.can_dm_pair(founder_id, counterpart_id, affiliate_id))
  );

drop policy if exists dm_messages_insert on public.dm_messages;
create policy dm_messages_insert
  on public.dm_messages
  for insert
  to authenticated
  with check (
    (select auth.uid()) = sender_id
    and exists (
      select 1
      from public.dm_threads t
      where t.id = dm_messages.thread_id
        and ((select auth.uid()) = t.founder_id or (select auth.uid()) = t.counterpart_id)
        and (select private.can_dm_pair(t.founder_id, t.counterpart_id, t.affiliate_id))
    )
  );

-- 5. MULTI-TENANT SCOPING FOR AFFILIATE CONTENT + STRICT NO-COMMERCIAL-ADS MONOPOLY
alter table public.box_events
  add column if not exists affiliate_id uuid references public.affiliate_communities(id) on delete cascade;

create index if not exists idx_box_events_affiliate_id
  on public.box_events (affiliate_id)
  where affiliate_id is not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'box_events_no_affiliate_ads_chk') then
    alter table public.box_events
      add constraint box_events_no_affiliate_ads_chk
      check (affiliate_id is null or (sponsor_partner_id is null and sponsor_name is null));
  end if;
end $$;

drop policy if exists box_events_insert_staff on public.box_events;
create policy box_events_insert_staff
  on public.box_events
  for insert
  to authenticated
  with check (
    (affiliate_id is null and (select private.is_staff()))
    or (affiliate_id is not null and (select private.is_affiliate_staff(affiliate_id)))
  );

drop policy if exists box_events_update_staff on public.box_events;
create policy box_events_update_staff
  on public.box_events
  for update
  to authenticated
  using (
    (affiliate_id is null and (select private.is_staff()))
    or (affiliate_id is not null and (select private.is_affiliate_staff(affiliate_id)))
  )
  with check (
    (affiliate_id is null and (select private.is_staff()))
    or (affiliate_id is not null and (select private.is_affiliate_staff(affiliate_id)))
  );

drop policy if exists box_applications_update on public.box_applications;
create policy box_applications_update
  on public.box_applications
  for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_staff())
    or exists (
      select 1 from public.box_events e
      where e.id = box_applications.event_id
        and e.affiliate_id is not null
        and (select private.is_affiliate_staff(e.affiliate_id))
    )
  )
  with check (
    (select auth.uid()) = user_id
    or (select private.is_staff())
    or exists (
      select 1 from public.box_events e
      where e.id = box_applications.event_id
        and e.affiliate_id is not null
        and (select private.is_affiliate_staff(e.affiliate_id))
    )
  );

alter table public.albums
  add column if not exists affiliate_id uuid references public.affiliate_communities(id) on delete cascade;

create index if not exists idx_albums_affiliate_id
  on public.albums (affiliate_id)
  where affiliate_id is not null;

drop policy if exists albums_insert_controlled on public.albums;
create policy albums_insert_controlled
  on public.albums
  for insert
  to authenticated
  with check (
    (select auth.uid()) = author_id
    and (
      (affiliate_id is null and (select private.can_post()))
      or (affiliate_id is not null and (select private.is_affiliate_staff(affiliate_id)))
    )
  );

alter table public.posts
  add column if not exists affiliate_id uuid references public.affiliate_communities(id) on delete cascade;

create index if not exists idx_posts_affiliate_id
  on public.posts (affiliate_id)
  where affiliate_id is not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'posts_no_affiliate_ads_chk') then
    alter table public.posts
      add constraint posts_no_affiliate_ads_chk
      check (
        affiliate_id is null
        or (
          post_type <> 'sponsored'
          and sponsor_cta_label is null
          and sponsor_cta_url is null
        )
      );
  end if;
end $$;

drop policy if exists posts_insert_controlled on public.posts;
create policy posts_insert_controlled
  on public.posts
  for insert
  to authenticated
  with check (
    (select auth.uid()) = author_id
    and (
      (affiliate_id is null and (select private.can_post()))
      or (affiliate_id is not null and (select private.is_affiliate_staff(affiliate_id)))
    )
  );

drop policy if exists posts_update_own_or_staff on public.posts;
create policy posts_update_own_or_staff
  on public.posts
  for update
  to authenticated
  using (
    (select auth.uid()) = author_id
    or (affiliate_id is null and (select private.is_staff()))
    or (affiliate_id is not null and (select private.is_affiliate_staff(affiliate_id)))
  )
  with check (
    (select auth.uid()) = author_id
    or (affiliate_id is null and (select private.is_staff()))
    or (affiliate_id is not null and (select private.is_affiliate_staff(affiliate_id)))
  );

drop policy if exists posts_delete_own_or_staff on public.posts;
create policy posts_delete_own_or_staff
  on public.posts
  for delete
  to authenticated
  using (
    (select auth.uid()) = author_id
    or (affiliate_id is null and (select private.is_staff()))
    or (affiliate_id is not null and (select private.is_affiliate_staff(affiliate_id)))
  );

-- Also ensure post_media can be inserted for Affiliate posts
drop policy if exists post_media_insert on public.post_media;
create policy post_media_insert
  on public.post_media
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_media.post_id
        and p.author_id = (select auth.uid())
    )
  );

-- Quizzes scoped to Affiliate Hubs
alter table public.quiz_sessions
  add column if not exists affiliate_id uuid references public.affiliate_communities(id) on delete cascade;

create index if not exists idx_quiz_sessions_affiliate_id
  on public.quiz_sessions (affiliate_id)
  where affiliate_id is not null;

drop policy if exists quiz_sessions_write_staff on public.quiz_sessions;
create policy quiz_sessions_write_staff
  on public.quiz_sessions
  for all
  to authenticated
  using (
    (affiliate_id is null and (select private.is_staff()))
    or (affiliate_id is not null and (select private.is_affiliate_staff(affiliate_id)))
  )
  with check (
    (affiliate_id is null and (select private.is_staff()))
    or (affiliate_id is not null and (select private.is_affiliate_staff(affiliate_id)))
  );

drop policy if exists quiz_questions_write_staff on public.quiz_questions;
create policy quiz_questions_write_staff
  on public.quiz_questions
  for all
  to authenticated
  using (
    exists (
      select 1 from public.quiz_sessions qs
      where qs.id = quiz_questions.session_id
        and (
          (qs.affiliate_id is null and (select private.is_staff()))
          or (qs.affiliate_id is not null and (select private.is_affiliate_staff(qs.affiliate_id)))
        )
    )
  )
  with check (
    exists (
      select 1 from public.quiz_sessions qs
      where qs.id = quiz_questions.session_id
        and (
          (qs.affiliate_id is null and (select private.is_staff()))
          or (qs.affiliate_id is not null and (select private.is_affiliate_staff(qs.affiliate_id)))
        )
    )
  );

-- Affiliate Top Gifters scoping
alter table public.tiktok_gift_events
  add column if not exists affiliate_id uuid references public.affiliate_communities(id) on delete cascade;

create index if not exists idx_tiktok_gift_events_affiliate_id
  on public.tiktok_gift_events (affiliate_id, gifted_at desc)
  where affiliate_id is not null;

create or replace function public.record_affiliate_gift_event(
  p_affiliate_id uuid,
  p_sender_handle text,
  p_sender_display_name text,
  p_coins_spent integer,
  p_gift_name text default 'TikTok Gift',
  p_source text default 'moderator_log',
  p_webhook_bridge_token text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bare text;
  v_clean text;
  v_recipient text;
  v_matched_user uuid;
  v_event_id uuid;
begin
  if p_affiliate_id is null then
    raise exception 'affiliate_id is required';
  end if;

  if not (select private.is_affiliate_staff(p_affiliate_id))
     and coalesce(p_webhook_bridge_token, '') <> 'trc-live-bridge-2026' then
    raise exception 'Only Affiliate Staff or the authorized LIVE bridge can log Affiliate gifts.';
  end if;

  v_bare := lower(trim(both '@' from coalesce(p_sender_handle, '')));
  if v_bare = '' or coalesce(p_coins_spent, 0) <= 0 then
    raise exception 'Valid sender TikTok handle and positive coins_spent required.';
  end if;
  v_clean := '@' || v_bare;

  select tiktok_handle into v_recipient
  from public.affiliate_communities
  where id = p_affiliate_id;

  select id into v_matched_user
  from public.profiles
  where lower(trim(both '@' from coalesce(tiktok_handle, ''))) = v_bare
     or lower(username) = v_bare
  limit 1;

  insert into public.tiktok_gift_events (
    affiliate_id,
    sender_user_id,
    sender_tiktok_handle,
    sender_display_name,
    gift_scope,
    recipient_handle,
    gift_name,
    coins_spent,
    source
  )
  values (
    p_affiliate_id,
    v_matched_user,
    v_clean,
    coalesce(nullif(btrim(p_sender_display_name), ''), v_clean),
    'host_stream',
    coalesce(v_recipient, '@affiliate'),
    coalesce(nullif(btrim(p_gift_name), ''), 'TikTok Gift'),
    p_coins_spent,
    case when p_source in ('live_connector', 'webhook', 'moderator_log') then p_source else 'moderator_log' end
  )
  returning id into v_event_id;

  return v_event_id;
end;
$$;

grant execute on function public.record_affiliate_gift_event(uuid, text, text, integer, text, text, text) to anon, authenticated;

-- 6. FOLLOW-FOR-FOLLOW (F4F) & GROW TRAIN MODULE
create table if not exists public.follow_train_entries (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid references public.affiliate_communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  tiktok_handle text not null,
  display_name text not null,
  current_followers integer not null default 0 check (current_followers >= 0),
  goal_label text not null default 'Road to 1K LIVE Unlock',
  niche_tag text not null default 'Creator & Community',
  follows_count integer not null default 0,
  created_at timestamptz not null default now()
);

create unique index if not exists uq_follow_train_main_user
  on public.follow_train_entries (user_id)
  where affiliate_id is null;

create unique index if not exists uq_follow_train_aff_user
  on public.follow_train_entries (affiliate_id, user_id)
  where affiliate_id is not null;

create index if not exists idx_follow_train_affiliate
  on public.follow_train_entries (affiliate_id, created_at desc);

create table if not exists public.follow_train_pledges (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.follow_train_entries(id) on delete cascade,
  follower_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (entry_id, follower_user_id)
);

create index if not exists idx_follow_train_pledges_entry
  on public.follow_train_pledges (entry_id);

create index if not exists idx_follow_train_pledges_user
  on public.follow_train_pledges (follower_user_id);

create or replace function private.sync_follow_train_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.follow_train_entries
    set follows_count = follows_count + 1
    where id = new.entry_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.follow_train_entries
    set follows_count = greatest(0, follows_count - 1)
    where id = old.entry_id;
    return old;
  end if;
  return null;
end;
$$;

revoke execute on function private.sync_follow_train_count() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_sync_follow_train_count') then
    create trigger trg_sync_follow_train_count
      after insert or delete on public.follow_train_pledges
      for each row execute function private.sync_follow_train_count();
  end if;
end $$;

alter table public.follow_train_entries enable row level security;
alter table public.follow_train_pledges enable row level security;

grant select on public.follow_train_entries, public.follow_train_pledges to anon, authenticated;
grant insert, update, delete on public.follow_train_entries to authenticated;
grant insert, delete on public.follow_train_pledges to authenticated;

drop policy if exists follow_train_entries_select on public.follow_train_entries;
create policy follow_train_entries_select
  on public.follow_train_entries for select to anon, authenticated using (true);

drop policy if exists follow_train_entries_insert on public.follow_train_entries;
create policy follow_train_entries_insert
  on public.follow_train_entries for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists follow_train_entries_update on public.follow_train_entries;
create policy follow_train_entries_update
  on public.follow_train_entries for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists follow_train_entries_delete on public.follow_train_entries;
create policy follow_train_entries_delete
  on public.follow_train_entries for delete to authenticated
  using (
    (select auth.uid()) = user_id
    or (affiliate_id is null and (select private.is_staff()))
    or (affiliate_id is not null and (select private.is_affiliate_staff(affiliate_id)))
  );

drop policy if exists follow_train_pledges_select on public.follow_train_pledges;
create policy follow_train_pledges_select
  on public.follow_train_pledges for select to anon, authenticated using (true);

drop policy if exists follow_train_pledges_insert on public.follow_train_pledges;
create policy follow_train_pledges_insert
  on public.follow_train_pledges for insert to authenticated
  with check ((select auth.uid()) = follower_user_id);

drop policy if exists follow_train_pledges_delete on public.follow_train_pledges;
create policy follow_train_pledges_delete
  on public.follow_train_pledges for delete to authenticated
  using ((select auth.uid()) = follower_user_id);

-- 7. INTERACTIVE LIVE BOX FORMAT SESSIONS (POP THE BALLOON, DEBATE JURY, TALENT, KING OF BOX)
create table if not exists public.live_interactive_sessions (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid references public.affiliate_communities(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  format_id text not null check (
    format_id in ('pop_the_balloon', 'hot_seat_debate', 'talent_showcase', 'king_of_the_box')
  ),
  title text not null,
  prompt_or_contestant text not null,
  option_a_label text not null default 'Keep Balloon 🎈',
  option_b_label text not null default 'Pop It 💥',
  votes_a integer not null default 0,
  votes_b integer not null default 0,
  streak_count integer not null default 0,
  balloons_intact integer not null default 8 check (balloons_intact between 0 and 8),
  status text not null default 'live' check (status in ('live', 'closed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_live_interactive_sessions_affiliate
  on public.live_interactive_sessions (affiliate_id, created_at desc);

create table if not exists public.live_interactive_votes (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.live_interactive_sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  choice text not null check (choice in ('a', 'b')),
  created_at timestamptz not null default now(),
  unique (session_id, user_id)
);

create index if not exists idx_live_interactive_votes_session
  on public.live_interactive_votes (session_id);

create index if not exists idx_live_interactive_votes_user
  on public.live_interactive_votes (user_id);

create or replace function private.sync_live_interactive_votes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.live_interactive_sessions
    set votes_a = votes_a + (case when new.choice = 'a' then 1 else 0 end),
        votes_b = votes_b + (case when new.choice = 'b' then 1 else 0 end)
    where id = new.session_id;
    return new;
  elsif tg_op = 'UPDATE' and old.choice <> new.choice then
    update public.live_interactive_sessions
    set votes_a = greatest(0, votes_a + (case when new.choice = 'a' then 1 else -1 end)),
        votes_b = greatest(0, votes_b + (case when new.choice = 'b' then 1 else -1 end))
    where id = new.session_id;
    return new;
  end if;
  return null;
end;
$$;

revoke execute on function private.sync_live_interactive_votes() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_sync_live_interactive_votes') then
    create trigger trg_sync_live_interactive_votes
      after insert or update on public.live_interactive_votes
      for each row execute function private.sync_live_interactive_votes();
  end if;
end $$;

alter table public.live_interactive_sessions enable row level security;
alter table public.live_interactive_votes enable row level security;

grant select on public.live_interactive_sessions, public.live_interactive_votes to anon, authenticated;
grant insert, update, delete on public.live_interactive_sessions to authenticated;
grant insert, update on public.live_interactive_votes to authenticated;

drop policy if exists live_interactive_sessions_select on public.live_interactive_sessions;
create policy live_interactive_sessions_select
  on public.live_interactive_sessions for select to anon, authenticated using (true);

drop policy if exists live_interactive_sessions_write on public.live_interactive_sessions;
create policy live_interactive_sessions_write
  on public.live_interactive_sessions for all to authenticated
  using (
    (affiliate_id is null and (select private.is_staff()))
    or (affiliate_id is not null and (select private.is_affiliate_staff(affiliate_id)))
  )
  with check (
    (affiliate_id is null and (select private.is_staff()))
    or (affiliate_id is not null and (select private.is_affiliate_staff(affiliate_id)))
  );

drop policy if exists live_interactive_votes_select on public.live_interactive_votes;
create policy live_interactive_votes_select
  on public.live_interactive_votes for select to anon, authenticated using (true);

drop policy if exists live_interactive_votes_insert on public.live_interactive_votes;
create policy live_interactive_votes_insert
  on public.live_interactive_votes for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists live_interactive_votes_update on public.live_interactive_votes;
create policy live_interactive_votes_update
  on public.live_interactive_votes for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Publish live interactive & follow train tables to Realtime
do $$
declare
  v_tbl text;
begin
  foreach v_tbl in array array['live_interactive_sessions', 'follow_train_entries']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_tbl);
    end if;
  end loop;
end $$;

-- 8. ATOMIC ADMIN RPC TO APPROVE AN AFFILIATE & AUTO-PROVISION THEIR LANDING HUB
create or replace function public.approve_affiliate_verification(
  p_request_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req record;
  v_prof record;
  v_slug text;
  v_clean_handle text;
  v_aff_id uuid;
begin
  if not (select private.is_admin()) then
    raise exception 'Only Mumcy Imisi or Chief Moderators can approve Affiliate hosts.';
  end if;

  select * into v_req
  from public.verification_requests
  where id = p_request_id;

  if not found then
    raise exception 'Verification request not found.';
  end if;

  select * into v_prof
  from public.profiles
  where id = v_req.user_id;

  perform set_config('trc.trusted_rpc', '1', true);

  update public.verification_requests
  set status = 'approved',
      reviewed_by = (select auth.uid())
  where id = p_request_id;

  v_clean_handle := '@' || lower(trim(both '@' from coalesce(v_req.tiktok_handle, v_prof.username)));

  update public.profiles
  set role = case when v_prof.role in ('mumcy_imisi', 'chief_moderator') then v_prof.role else 'affiliate'::public.clan_role end,
      is_verified = true,
      tiktok_handle = coalesce(v_prof.tiktok_handle, v_clean_handle)
  where id = v_req.user_id;

  select id into v_aff_id
  from public.affiliate_communities
  where owner_id = v_req.user_id
  limit 1;

  if v_aff_id is null then
    v_slug := lower(regexp_replace(
      coalesce(nullif(btrim(v_req.community_name), ''), v_prof.display_name || '-arena'),
      '[^a-zA-Z0-9]+', '-', 'g'
    ));
    v_slug := trim(both '-' from v_slug);
    if v_slug = '' then
      v_slug := lower(v_prof.username) || '-hub';
    end if;
    if exists (select 1 from public.affiliate_communities where slug = v_slug) then
      v_slug := v_slug || '-' || substr(replace(v_req.user_id::text, '-', ''), 1, 4);
    end if;

    insert into public.affiliate_communities (
      owner_id,
      slug,
      community_name,
      host_name,
      tiktok_handle,
      tiktok_url,
      avatar_url,
      bio,
      what_they_do,
      community_member_count,
      subscribed_formats
    )
    values (
      v_req.user_id,
      v_slug,
      coalesce(nullif(btrim(v_req.community_name), ''), v_prof.display_name || ' Community Arena'),
      v_prof.display_name,
      v_clean_handle,
      'https://www.tiktok.com/' || v_clean_handle,
      v_prof.avatar_url,
      coalesce(nullif(btrim(v_req.note), ''), 'Official TRC Affiliate Box Game & Community Arena.'),
      coalesce(nullif(btrim(v_req.note), ''), 'TikTok LIVE Multi-Guest Box Games & Community Growth'),
      greatest(1, coalesce(v_req.community_member_count, 500)),
      coalesce(nullif(v_req.subscribed_formats, '{}'), array['rep_box_battles', 'follow_for_follow'])
    )
    returning id into v_aff_id;
  else
    update public.affiliate_communities
    set subscribed_formats = coalesce(nullif(v_req.subscribed_formats, '{}'), subscribed_formats),
        community_name = coalesce(nullif(btrim(v_req.community_name), ''), community_name)
    where id = v_aff_id;
  end if;

  return v_aff_id;
end;
$$;

grant execute on function public.approve_affiliate_verification(uuid) to authenticated;

notify pgrst, 'reload schema';
