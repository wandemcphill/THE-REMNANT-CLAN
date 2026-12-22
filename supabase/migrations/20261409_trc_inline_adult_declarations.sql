-- Inline, account-level 18+ declarations for threshold-only TRC features.
-- This is distinct from DOB-based eligibility required by Connections/JAPA age calculations.

alter table public.trc_account_age_attestations
  add column if not exists adult_declaration_at timestamptz;

alter table public.trc_account_age_attestations
  drop constraint if exists trc_age_dob_required_unless_conflict_chk;

alter table public.trc_account_age_attestations
  add constraint trc_age_dob_required_unless_conflict_chk check (
    status = 'conflict_pending_review'
    or date_of_birth is not null
    or adult_declaration_at is not null
  );

create or replace function public.trc_account_age_attestations_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    if old.date_of_birth is not null
       and new.date_of_birth is distinct from old.date_of_birth
       and coalesce(auth.role(), 'service_role') <> 'service_role' then
      raise exception 'TRC account date of birth is locked once attested' using errcode = '42501';
    end if;
    if old.adult_declaration_at is not null
       and new.adult_declaration_at is distinct from old.adult_declaration_at
       and coalesce(auth.role(), 'service_role') <> 'service_role' then
      raise exception 'TRC adult declaration is locked once recorded' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- The helper is not exposed to client roles. Only trusted SECURITY DEFINER RPCs use it.
create or replace function private.trc_account_has_18plus_attestation(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.trc_account_age_attestations a
    where a.user_id = p_user_id
      and a.status in ('attested', 'staff_resolved')
      and (
        (a.date_of_birth is not null
          and a.date_of_birth <= (current_date - interval '18 years')::date)
        or
        (a.date_of_birth is null and a.adult_declaration_at is not null)
      )
  );
$$;

revoke all on function private.trc_account_has_18plus_attestation(uuid)
  from public, anon, authenticated;

-- Sponsored giveaway entry now accepts either an existing adult DOB record or the new
-- one-click 18+ declaration. Underage and conflict-pending records remain ineligible.
-- Preserve the published schedule cutoff introduced by the automatic-draw migration.
-- Members must declare on-page; underage and conflict-pending records remain blocked.
create or replace function public.trc_sponsored_giveaway_enter(
  p_giveaway_id uuid,
  p_follow_acknowledged boolean default false,
  p_action_handle text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_status text;
  v_draw_at timestamptz;
  v_entry_id uuid;
begin
  if v_uid is null then raise exception 'Sign in to enter'; end if;

  select status, draw_at into v_status, v_draw_at
  from public.trc_sponsored_giveaways
  where id = p_giveaway_id
  for update;

  if not found then raise exception 'Sponsored giveaway not found'; end if;
  if v_status <> 'open' then raise exception 'This sponsored giveaway is not accepting entries'; end if;
  if v_draw_at is not null and now() >= v_draw_at then
    raise exception 'Entries are closed; the automatic system draw is starting';
  end if;

  if not private.trc_account_has_18plus_attestation(v_uid) then
    raise exception 'Confirm that you are 18 or older on this page before entering the giveaway';
  end if;

  insert into public.trc_sponsored_giveaway_entries(
    giveaway_id,user_id,sponsor_follow_acknowledged,sponsor_action_handle
  ) values (p_giveaway_id,v_uid,false,null)
  on conflict (giveaway_id,user_id) do nothing
  returning id into v_entry_id;

  if v_entry_id is null then
    return jsonb_build_object('entered',true,'already_entered',true);
  end if;

  update public.trc_sponsored_giveaways
  set entries_count=entries_count+1,updated_at=now()
  where id=p_giveaway_id;

  return jsonb_build_object('entered',true,'already_entered',false,'follow_required',false);
end;
$function$;
