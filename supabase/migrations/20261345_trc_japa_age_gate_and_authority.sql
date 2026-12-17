-- JAPA: server-held 18+ attestation and server authority over Phases 7-9.
-- Soft ledgers only. Does not touch TRC Coin, wallets, raffle or Danfo tables.

-- 1. Self-declared date of birth, held on the player and locked once set.
alter table public.japa_players
  add column if not exists date_of_birth date,
  add column if not exists age_attested_at timestamptz,
  add column if not exists age_verified_by text not null default 'self_declared';

create or replace function public.japa_players_age_guard()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and old.date_of_birth is not null then
    if new.date_of_birth is distinct from old.date_of_birth
       or new.age_attested_at is distinct from old.age_attested_at
       or new.age_verified_by is distinct from old.age_verified_by then
      -- Only the service role (support tooling) may correct an attestation.
      if coalesce(auth.role(), 'service_role') = 'service_role' then
        return new;
      end if;
      raise exception 'JAPA date of birth is locked once set' using errcode = '42501';
    end if;
  end if;

  if new.date_of_birth is not null then
    -- An under-18 date of birth is stored on purpose: it is locked by this trigger, so a member
    -- who is turned away cannot simply try again with a different date.
    if new.date_of_birth > current_date or new.date_of_birth < date '1900-01-01' then
      raise exception 'Invalid date of birth' using errcode = '23514';
    end if;
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
      -- Members can only ever attest for themselves, now.
      new.age_verified_by := 'self_declared';
      new.age_attested_at := now();
    elsif new.age_attested_at is null then
      new.age_attested_at := now();
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists japa_players_age_guard on public.japa_players;
create trigger japa_players_age_guard
  before insert or update on public.japa_players
  for each row execute function public.japa_players_age_guard();

-- Characters are only reachable for members whose locked date of birth makes them an adult.
drop policy if exists japa_characters_own on public.japa_characters;
create policy japa_characters_own on public.japa_characters
  for all to authenticated
  using (
    exists (
      select 1 from public.japa_players p
      where p.id = japa_characters.player_id
        and p.trc_user_id = auth.uid()
        and p.date_of_birth is not null
        and p.date_of_birth <= (current_date - interval '18 years')::date
    )
  )
  with check (
    exists (
      select 1 from public.japa_players p
      where p.id = japa_characters.player_id
        and p.trc_user_id = auth.uid()
        and p.date_of_birth is not null
        and p.date_of_birth <= (current_date - interval '18 years')::date
    )
  );
-- 2. Phase 7-9 state is written by the server only.
--    Browser sessions cannot add, change or remove these keys from save_blob.
create or replace function public.japa_characters_protect_authoritative_keys()
returns trigger
language plpgsql
as $$
declare
  protected_keys constant text[] := array[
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

drop trigger if exists japa_characters_protect_authoritative_keys on public.japa_characters;
create trigger japa_characters_protect_authoritative_keys
  before insert or update on public.japa_characters
  for each row execute function public.japa_characters_protect_authoritative_keys();

-- 3. Compare-and-swap write of one authoritative phase state.
--    p_prev_revision is the revision the server read (null when the key was absent).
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
begin
  if p_key not in ('phase7Ventures', 'phase8Consequences', 'phase9Production') then
    raise exception 'Unsupported JAPA phase key %', p_key using errcode = '22023';
  end if;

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
          array[case p_key
            when 'phase7Ventures' then 'schemaPhase7'
            when 'phase8Consequences' then 'schemaPhase8'
            else 'schemaPhase9'
          end],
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
