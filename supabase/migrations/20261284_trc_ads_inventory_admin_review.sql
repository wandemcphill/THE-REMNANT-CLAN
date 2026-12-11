-- ============================================================================
-- Advertising desk: inquiry review, sponsorship entitlement upsert/approve,
-- and projected billing settlement drafts (no live ad-network credentials).
-- ============================================================================

create or replace function public.trc_ad_inquiry_set_status(
  p_inquiry_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.ad_inquiries%rowtype;
  v_from text;
  v_to text := lower(trim(coalesce(p_status, '')));
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if not (private.is_admin() or private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised';
  end if;
  if v_to not in ('new', 'reviewing', 'approved', 'archived') then
    raise exception 'invalid inquiry status';
  end if;

  select * into v_row
  from public.ad_inquiries
  where id = p_inquiry_id
  for update;
  if not found then
    raise exception 'inquiry not found';
  end if;

  v_from := v_row.status;
  if v_from is distinct from v_to then
    if not (
      (v_from = 'new' and v_to in ('reviewing', 'archived'))
      or (v_from = 'reviewing' and v_to in ('approved', 'archived', 'new'))
      or (v_from = 'approved' and v_to in ('archived', 'reviewing'))
      or (v_from = 'archived' and v_to = 'reviewing')
    ) then
      raise exception 'invalid inquiry status transition from % to %', v_from, v_to;
    end if;
  end if;

  update public.ad_inquiries
  set status = v_to
  where id = p_inquiry_id
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'status', v_row.status,
    'company_or_name', v_row.company_or_name,
    'desired_tier', v_row.desired_tier
  );
end;
$$;

revoke all on function public.trc_ad_inquiry_set_status(uuid, text) from public, anon;
grant execute on function public.trc_ad_inquiry_set_status(uuid, text) to authenticated;

create or replace function public.trc_sponsorship_entitlement_upsert(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p_payload->>'id', '')::uuid;
  v_sponsor uuid := nullif(p_payload->>'sponsor_id', '')::uuid;
  v_campaign uuid := nullif(p_payload->>'ad_campaign_id', '')::uuid;
  v_tier text := lower(trim(coalesce(p_payload->>'tier', 'supporting')));
  v_category text := nullif(trim(coalesce(p_payload->>'category_key', '')), '');
  v_exclusive boolean := coalesce((p_payload->>'exclusive_category')::boolean, false);
  v_surfaces jsonb := coalesce(p_payload->'allowed_surfaces', '[]'::jsonb);
  v_starts timestamptz := nullif(p_payload->>'starts_at', '')::timestamptz;
  v_ends timestamptz := nullif(p_payload->>'ends_at', '')::timestamptz;
  v_approve boolean := coalesce((p_payload->>'approve_now')::boolean, false);
  v_row public.trc_sponsorship_entitlements%rowtype;
  v_surface text;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if not (private.is_admin() or private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised';
  end if;
  if v_sponsor is null then
    raise exception 'sponsor_id required';
  end if;
  if not exists (select 1 from public.trc_sponsors s where s.id = v_sponsor) then
    raise exception 'sponsor not found';
  end if;
  if v_campaign is not null
     and not exists (select 1 from public.ad_campaigns c where c.id = v_campaign) then
    raise exception 'ad campaign not found';
  end if;
  if v_tier not in ('principal', 'supporting') then
    raise exception 'tier must be principal or supporting';
  end if;
  if v_category is null then
    raise exception 'category_key required';
  end if;
  if v_starts is null or v_ends is null or v_ends <= v_starts then
    raise exception 'valid starts_at and ends_at required';
  end if;
  if jsonb_typeof(v_surfaces) is distinct from 'array' or jsonb_array_length(v_surfaces) < 1 then
    raise exception 'allowed_surfaces must be a non-empty array';
  end if;

  for v_surface in
    select jsonb_array_elements_text(v_surfaces)
  loop
    if v_surface not in (
      'dashboard', 'competition_page', 'registration', 'waiting_room',
      'round_break', 'results', 'podium', 'leaderboard'
    ) then
      raise exception 'invalid allowed surface: %', v_surface;
    end if;
  end loop;

  if v_id is null then
    insert into public.trc_sponsorship_entitlements (
      sponsor_id, ad_campaign_id, tier, category_key, exclusive_category,
      allowed_surfaces, starts_at, ends_at, approved_by, approved_at
    ) values (
      v_sponsor, v_campaign, v_tier, v_category, v_exclusive,
      v_surfaces, v_starts, v_ends,
      case when v_approve then v_uid else null end,
      case when v_approve then now() else null end
    )
    returning * into v_row;
  else
    update public.trc_sponsorship_entitlements
    set sponsor_id = v_sponsor,
        ad_campaign_id = v_campaign,
        tier = v_tier,
        category_key = v_category,
        exclusive_category = v_exclusive,
        allowed_surfaces = v_surfaces,
        starts_at = v_starts,
        ends_at = v_ends,
        approved_by = case
          when v_approve then v_uid
          when coalesce((p_payload->>'clear_approval')::boolean, false) then null
          else approved_by
        end,
        approved_at = case
          when v_approve then coalesce(approved_at, now())
          when coalesce((p_payload->>'clear_approval')::boolean, false) then null
          else approved_at
        end
    where id = v_id
    returning * into v_row;
    if not found then
      raise exception 'entitlement not found';
    end if;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'sponsor_id', v_row.sponsor_id,
    'ad_campaign_id', v_row.ad_campaign_id,
    'tier', v_row.tier,
    'category_key', v_row.category_key,
    'allowed_surfaces', v_row.allowed_surfaces,
    'starts_at', v_row.starts_at,
    'ends_at', v_row.ends_at,
    'approved_at', v_row.approved_at
  );
end;
$$;

revoke all on function public.trc_sponsorship_entitlement_upsert(jsonb) from public, anon;
grant execute on function public.trc_sponsorship_entitlement_upsert(jsonb) to authenticated;

create or replace function public.trc_ad_revenue_settlement_draft(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p_payload->>'id', '')::uuid;
  v_sponsor uuid := nullif(p_payload->>'sponsor_id', '')::uuid;
  v_campaign uuid := nullif(p_payload->>'ad_campaign_id', '')::uuid;
  v_ref text := nullif(trim(coalesce(p_payload->>'external_reference', '')), '');
  v_projected numeric(18, 2) := coalesce((p_payload->>'projected_ngn')::numeric, 0);
  v_status text := lower(trim(coalesce(p_payload->>'status', 'projected')));
  v_notes text := nullif(trim(coalesce(p_payload->>'notes', '')), '');
  v_row public.trc_ad_revenue_settlements%rowtype;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if not (private.is_admin() or private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised';
  end if;
  if v_ref is null or char_length(v_ref) < 4 then
    raise exception 'external_reference required';
  end if;
  if v_projected < 0 then
    raise exception 'projected_ngn must be non-negative';
  end if;
  -- Billing hook only: never write reconciled/received here without live cash proof.
  if v_status not in ('projected', 'invoiced') then
    raise exception 'draft status must be projected or invoiced';
  end if;
  if v_sponsor is not null
     and not exists (select 1 from public.trc_sponsors s where s.id = v_sponsor) then
    raise exception 'sponsor not found';
  end if;
  if v_campaign is not null
     and not exists (select 1 from public.ad_campaigns c where c.id = v_campaign) then
    raise exception 'ad campaign not found';
  end if;

  if v_id is null then
    insert into public.trc_ad_revenue_settlements (
      sponsor_id, ad_campaign_id, external_reference, currency,
      projected_ngn, earned_ngn, received_ngn, reconciled_ngn, status, notes
    ) values (
      v_sponsor, v_campaign, v_ref, 'NGN',
      v_projected, 0, 0, 0, v_status, v_notes
    )
    returning * into v_row;
  else
    update public.trc_ad_revenue_settlements
    set sponsor_id = v_sponsor,
        ad_campaign_id = v_campaign,
        external_reference = v_ref,
        projected_ngn = v_projected,
        status = v_status,
        notes = v_notes
    where id = v_id
      and status in ('projected', 'invoiced')
    returning * into v_row;
    if not found then
      raise exception 'settlement draft not found or already past draft stage';
    end if;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'external_reference', v_row.external_reference,
    'status', v_row.status,
    'projected_ngn', v_row.projected_ngn,
    'reconciled_ngn', v_row.reconciled_ngn,
    'eligible_for_prize_pool_guarantee', false
  );
end;
$$;

revoke all on function public.trc_ad_revenue_settlement_draft(jsonb) from public, anon;
grant execute on function public.trc_ad_revenue_settlement_draft(jsonb) to authenticated;
