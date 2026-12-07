-- One consent authority. Legacy CRM opt-in flags are profile fields, not consent.
-- Preference writes go through trc_comm_set_preference so every change is audited.

revoke insert, update, delete on public.trc_comm_preferences from authenticated, anon, public;

drop policy if exists trc_comm_preferences_own on public.trc_comm_preferences;
drop policy if exists trc_comm_preferences_select_own on public.trc_comm_preferences;
create policy trc_comm_preferences_select_own
  on public.trc_comm_preferences
  for select
  to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()));

create or replace function public.save_audience_preferences(
  p_gender text default null,
  p_age_range text default null,
  p_email text default null,
  p_whatsapp_phone text default null,
  p_opt_in_email boolean default false,
  p_opt_in_whatsapp boolean default false,
  p_dismissed boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_already_rewarded boolean := false;
  v_grant_bonus boolean := false;
  v_phone text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  -- p_opt_in_email and p_opt_in_whatsapp are retained so existing clients still
  -- resolve this signature. They are not written and are not consent.

  select reward_claimed
    into v_already_rewarded
  from public.member_audience_crm
  where user_id = v_uid;

  v_phone := public.trc_comm_normalize_phone(p_whatsapp_phone);

  if not coalesce(v_already_rewarded, false)
     and (coalesce(p_email, '') <> '' or v_phone is not null)
     and coalesce(p_age_range, '') <> '' then
    v_grant_bonus := true;
  end if;

  insert into public.member_audience_crm (
    user_id, gender, age_range, email, whatsapp_phone, phone_e164,
    opt_in_email, opt_in_whatsapp, reward_claimed, dismissed_prompt, updated_at
  )
  values (
    v_uid,
    case when p_gender in ('male', 'female', 'prefer_not_to_say') then p_gender else null end,
    case when p_age_range in ('18-24', '25-34', '35-44', '45-54', '55+') then p_age_range else null end,
    nullif(trim(coalesce(p_email, '')), ''),
    nullif(trim(coalesce(p_whatsapp_phone, '')), ''),
    v_phone,
    false,
    false,
    coalesce(v_already_rewarded, false) or v_grant_bonus,
    coalesce(p_dismissed, false),
    now()
  )
  on conflict (user_id) do update
    set gender = coalesce(excluded.gender, public.member_audience_crm.gender),
        age_range = coalesce(excluded.age_range, public.member_audience_crm.age_range),
        email = coalesce(excluded.email, public.member_audience_crm.email),
        whatsapp_phone = coalesce(excluded.whatsapp_phone, public.member_audience_crm.whatsapp_phone),
        phone_e164 = coalesce(excluded.phone_e164, public.member_audience_crm.phone_e164),
        phone_verified_at = case
          when excluded.phone_e164 is distinct from public.member_audience_crm.phone_e164 then null
          else public.member_audience_crm.phone_verified_at
        end,
        reward_claimed = public.member_audience_crm.reward_claimed or v_grant_bonus,
        dismissed_prompt = excluded.dismissed_prompt,
        updated_at = now();

  if v_grant_bonus then
    perform set_config('trc.trusted_rpc', '1', true);
    update public.profiles
    set loyalty_points = loyalty_points + 50,
        raffle_tickets = raffle_tickets + 1
    where id = v_uid;
  end if;

  return jsonb_build_object('saved', true, 'bonus_awarded', v_grant_bonus, 'phone_e164', v_phone);
end;
$$;

revoke all on function public.save_audience_preferences(text, text, text, text, boolean, boolean, boolean) from public, anon;
grant execute on function public.save_audience_preferences(text, text, text, text, boolean, boolean, boolean) to authenticated, service_role;
