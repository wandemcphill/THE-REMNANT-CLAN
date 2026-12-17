-- JAPA: extend server authority from Phases 7-9 to Phases 2-6.
-- Browser sessions can no longer add, change or remove any phase state in save_blob.
-- Soft ledgers only. Does not touch TRC Coin, wallets, raffle or Danfo tables.

create or replace function public.japa_characters_protect_authoritative_keys()
returns trigger
language plpgsql
as $$
declare
  protected_keys constant text[] := array[
    'phase2Vitals', 'schemaPhase2',
    'phase3Identity', 'schemaPhase3',
    'phase4Relationships', 'schemaPhase4',
    'phase5Social', 'schemaPhase5',
    'phase6Shared', 'schemaPhase6',
    'phase7Ventures', 'schemaPhase7',
    'phase8Consequences', 'schemaPhase8',
    'phase9Production', 'schemaPhase9'
  ];
  k text;
  next_blob jsonb;
begin
  if coalesce(auth.role(), 'service_role') = 'service_role' then
    return new;
  end if;

  next_blob := coalesce(new.save_blob, '{}'::jsonb);
  foreach k in array protected_keys loop
    next_blob := next_blob - k;
    if tg_op = 'UPDATE' and old.save_blob ? k then
      next_blob := jsonb_set(next_blob, array[k], old.save_blob -> k);
    end if;
  end loop;
  new.save_blob := next_blob;
  return new;
end;
$$;

create or replace function public.japa_cas_phase_state(
  p_character_id uuid,
  p_key text,
  p_prev_revision integer,
  p_next jsonb
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_blob jsonb;
  current_revision integer;
  schema_key text;
begin
  if p_key not in (
    'phase2Vitals', 'phase3Identity', 'phase4Relationships', 'phase5Social', 'phase6Shared',
    'phase7Ventures', 'phase8Consequences', 'phase9Production'
  ) then
    raise exception 'Unsupported JAPA phase key %', p_key using errcode = '22023';
  end if;

  schema_key := 'schemaPhase' || substring(p_key from '^phase([0-9])');

  select save_blob into current_blob
    from public.japa_characters
    where id = p_character_id
    for update;

  if not found then
    return false;
  end if;

  current_revision := nullif(current_blob -> p_key ->> 'revision', '')::integer;
  if current_revision is distinct from p_prev_revision then
    return false;
  end if;

  update public.japa_characters
    set save_blob = jsonb_set(
          jsonb_set(coalesce(save_blob, '{}'::jsonb), array[p_key], p_next, true),
          array[schema_key],
          coalesce(p_next -> 'schema', 'null'::jsonb),
          true
        ),
        updated_at = now()
    where id = p_character_id;

  return true;
end;
$$;

revoke all on function public.japa_cas_phase_state(uuid, text, integer, jsonb) from public;
revoke all on function public.japa_cas_phase_state(uuid, text, integer, jsonb) from anon, authenticated;
grant execute on function public.japa_cas_phase_state(uuid, text, integer, jsonb) to service_role;
