-- TRC platform identity verification reuse.
-- connections_verification_records is the shared audit/history ledger for the
-- one account-level identity check consumed by Connections, Ajo and Trader.
-- It remains append/history based; the newest record is the current decision.

alter table public.connections_verification_records
  add column if not exists source_context text not null default 'connections',
  add column if not exists provider_session_url text;

alter table public.connections_verification_records
  drop constraint if exists connections_verification_source_context_check;

alter table public.connections_verification_records
  add constraint connections_verification_source_context_check
  check (source_context in ('connections', 'ajo', 'trader'));

create index if not exists idx_connections_verification_current
  on public.connections_verification_records (user_id, created_at desc, id desc);

-- A trader can only be approved when the latest platform identity decision is
-- verified and still active. Admin manual verification writes the same ledger,
-- so Didit failure does not block the documented admin fallback.
create or replace function public.trc_trader_review_application(
  p_profile_id uuid,
  p_decision text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_row public.trc_trader_profiles;
  v_to text;
  v_identity public.connections_verification_records;
begin
  if auth.role() is distinct from 'service_role' and not private.trc_coin_is_finance_reviewer() then
    raise exception 'not authorised to review traders';
  end if;
  if p_decision in ('reject', 'rejected') and nullif(trim(p_reason), '') is null then
    raise exception 'rejection reason required';
  end if;

  select * into v_row
  from public.trc_trader_profiles
  where id = p_profile_id
  for update;

  if not found then
    raise exception 'trader profile not found';
  end if;

  v_to := case lower(trim(p_decision))
    when 'approve' then 'approved'
    when 'approved' then 'approved'
    when 'reject' then 'rejected'
    when 'rejected' then 'rejected'
    when 'suspend' then 'suspended'
    when 'suspended' then 'suspended'
    when 'freeze' then 'frozen'
    when 'frozen' then 'frozen'
    when 'request_info' then 'pending_review'
    else null
  end;

  if v_to is null then
    raise exception 'invalid decision';
  end if;

  if v_to = 'approved' then
    select * into v_identity
    from public.connections_verification_records
    where user_id = v_row.user_id
      and step = 'identity_liveness'
    order by created_at desc, id desc
    limit 1;

    if not found
       or v_identity.status <> 'verified'
       or (v_identity.expires_at is not null and v_identity.expires_at <= now()) then
      raise exception 'active TRC platform identity verification is required before trader approval';
    end if;
  end if;

  update public.trc_trader_profiles
  set status = v_to,
      rejection_reason = case when v_to = 'rejected' then p_reason else rejection_reason end,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      verified_at = case when v_to = 'approved' then now() else verified_at end,
      updated_at = now()
  where id = p_profile_id;

  if v_to = 'approved' then
    perform public.trc_coin_ensure_user_accounts(v_row.user_id, true);
  end if;

  insert into public.trc_trader_review_events(trader_profile_id, reviewer_id, from_status, to_status, reason)
  values (p_profile_id, auth.uid(), v_row.status, v_to, p_reason);

  insert into public.trc_coin_audit_events(event_type, actor_user_id, subject_user_id, entity_type, entity_id, detail)
  values ('trader_review', auth.uid(), v_row.user_id, 'trc_trader_profiles', p_profile_id::text,
    jsonb_build_object('decision', p_decision, 'to', v_to, 'reason', p_reason));
end;
$function$;

revoke all on function public.trc_trader_review_application(uuid, text, text) from public, anon;
grant execute on function public.trc_trader_review_application(uuid, text, text) to authenticated, service_role;
