-- =============================================================================
-- 20261430: TRC BIRTHDAY CELEBRATIONS LANE
--
-- Separate deliverable from Ajo financials:
--   - Admin/moderator scheduled birthday posts with celebrant tagging & photo/video media
--   - Idempotent Africa/Lagos birthday publishing with advisory lock
--   - Celebrant-bound TRC gifting via existing trc_send_gift + trc_gift_programmes
--     (reads active gift programme split at transaction time; NEVER credits the
--     moderator/post author unless that person IS the tagged celebrant).
-- =============================================================================

create table if not exists public.trc_birthday_posts (
  id uuid primary key default gen_random_uuid(),
  celebrant_user_id uuid not null references public.profiles(id) on delete restrict,
  created_by_user_id uuid not null references public.profiles(id) on delete restrict,
  celebration_date date not null,
  timezone text not null default 'Africa/Lagos' check (timezone = 'Africa/Lagos'),
  publish_at timestamptz not null,
  published_at timestamptz,
  status text not null default 'SCHEDULED' check (status in ('SCHEDULED', 'PUBLISHED', 'CANCELLED')),
  title text not null check (char_length(btrim(title)) between 2 and 160),
  caption text not null default '' check (char_length(caption) <= 2000),
  media_items jsonb not null default '[]'::jsonb check (jsonb_typeof(media_items) = 'array'),
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_trc_birthday_posts_schedule
  on public.trc_birthday_posts (status, publish_at, celebration_date);
create index if not exists idx_trc_birthday_posts_celebrant
  on public.trc_birthday_posts (celebrant_user_id, celebration_date desc);

alter table public.trc_birthday_posts enable row level security;

create policy trc_birthday_posts_public_published_read
  on public.trc_birthday_posts
  for select
  to authenticated
  using (status = 'PUBLISHED' or private.is_staff());

create policy trc_birthday_posts_staff_insert
  on public.trc_birthday_posts
  for insert
  to authenticated
  with check (private.is_staff() and created_by_user_id = (select auth.uid()));

create policy trc_birthday_posts_staff_update
  on public.trc_birthday_posts
  for update
  to authenticated
  using (private.is_staff())
  with check (private.is_staff());

revoke all on public.trc_birthday_posts from anon, authenticated;
grant select, insert, update on public.trc_birthday_posts to authenticated;
grant all on public.trc_birthday_posts to service_role;

-- Idempotent Africa/Lagos birthday publishing RPC.
create or replace function public.trc_publish_due_birthday_posts(
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $bpub$
declare
  v_got_lock boolean;
  v_lagos_today date;
  v_published_ids uuid[] := '{}'::uuid[];
begin
  if private.trc_finance_worker_authorized() is not true and not private.is_staff() then
    raise exception 'staff or worker authorization required';
  end if;

  v_got_lock := pg_try_advisory_xact_lock(hashtext('trc_birthday_posts_publish_sweep'));
  if not v_got_lock then
    return jsonb_build_object(
      'ok', true,
      'lease_busy', true,
      'published_count', 0,
      'published_ids', '[]'::jsonb
    );
  end if;

  v_lagos_today := (p_now at time zone 'Africa/Lagos')::date;

  with due as (
    select id
    from public.trc_birthday_posts
    where status = 'SCHEDULED'
      and (publish_at <= p_now or celebration_date <= v_lagos_today)
    order by publish_at asc, id asc
    for update skip locked
  ),
  updated as (
    update public.trc_birthday_posts p
    set status = 'PUBLISHED',
        published_at = coalesce(p.published_at, p_now),
        updated_at = p_now
    from due
    where p.id = due.id
    returning p.id
  )
  select coalesce(array_agg(id), '{}'::uuid[]) into v_published_ids from updated;

  return jsonb_build_object(
    'ok', true,
    'lease_busy', false,
    'lagos_date', v_lagos_today,
    'published_count', coalesce(array_length(v_published_ids, 1), 0),
    'published_ids', to_jsonb(v_published_ids)
  );
end;
$bpub$;
revoke all on function public.trc_publish_due_birthday_posts(timestamptz) from public, anon;
grant execute on function public.trc_publish_due_birthday_posts(timestamptz) to authenticated, service_role;

-- Extend private.trc_gift_assert_content_attribution so 'birthday_post' gifts
-- are STRICTLY celebrant-bound: beneficiary MUST equal trc_birthday_posts.celebrant_user_id.
-- A moderator or post author can NEVER receive birthday gifts unless they ARE the celebrant.
do $$
begin
  if to_regprocedure('private.trc_gift_assert_content_attribution(text, uuid, uuid)') is not null then
    create or replace function private.trc_gift_assert_content_attribution(
      p_content_type text,
      p_content_id uuid,
      p_beneficiary uuid
    )
    returns void
    language plpgsql
    security definer
    set search_path = ''
    as $gf$
    declare
      v_owner uuid;
      v_status text;
    begin
      if p_content_type is null and p_content_id is null then return; end if;
      if p_content_type is null or p_content_id is null then
        raise exception 'content_type and content_id must both be provided';
      end if;
      if p_content_type = 'profile' then
        if p_content_id is distinct from p_beneficiary then raise exception 'profile content_id must equal beneficiary'; end if;
        if not exists (select 1 from public.profiles where id = p_content_id) then raise exception 'profile content not found'; end if;
        return;
      end if;
      if p_content_type = 'post' then
        select author_id into v_owner from public.posts where id = p_content_id;
        if v_owner is null then raise exception 'post content not found'; end if;
        if v_owner is distinct from p_beneficiary then raise exception 'post does not belong to beneficiary'; end if;
        return;
      end if;
      if p_content_type = 'box_application' then
        select coalesce(beneficiary_profile_id, user_id) into v_owner from public.box_applications where id = p_content_id;
        if v_owner is null then raise exception 'box application content not found'; end if;
        if v_owner is distinct from p_beneficiary then raise exception 'box application does not belong to beneficiary'; end if;
        return;
      end if;
      if p_content_type = 'boxer' then
        select user_id into v_owner from public.trc_bx_fighters where id = p_content_id and is_archived = false;
        if v_owner is null then raise exception 'boxer content not found'; end if;
        if v_owner is distinct from p_beneficiary then raise exception 'boxer does not belong to beneficiary'; end if;
        return;
      end if;
      if p_content_type = 'gifter' then
        if p_content_id is distinct from p_beneficiary then raise exception 'gifter content_id must equal beneficiary'; end if;
        if not exists (select 1 from public.profiles where id = p_content_id and role = 'gifter') then raise exception 'gifter profile not found'; end if;
        return;
      end if;
      if p_content_type = 'sponsor' then
        if not exists (select 1 from public.trc_sponsors where id = p_content_id and is_active) then raise exception 'sponsor content not found'; end if;
        if not exists (select 1 from public.trc_sponsor_operators o where o.sponsor_id = p_content_id and o.user_id = p_beneficiary) then
          raise exception 'beneficiary is not an authorised operator of sponsor content';
        end if;
        return;
      end if;
      if p_content_type = 'birthday_post' then
        select celebrant_user_id, status
        into v_owner, v_status
        from public.trc_birthday_posts
        where id = p_content_id;
        if v_owner is null then
          raise exception 'birthday post content not found';
        end if;
        if v_status <> 'PUBLISHED' then
          raise exception 'birthday post is not published for gifting';
        end if;
        if v_owner is distinct from p_beneficiary then
          raise exception 'birthday post gifts must credit the tagged celebrant, not the author or moderator';
        end if;
        return;
      end if;
      raise exception 'unsupported gift content_type';
    end;
    $gf$;
  end if;
end;
$$;
