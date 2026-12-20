-- TRC Central Account-Level Age Attestation & Public Connections Preview Opt-In
-- Backwards-compatible migration: preserves legacy `connections_private_dob` and
-- `japa_players.date_of_birth` while establishing one canonical private age table
-- (`public.trc_account_age_attestations`) and immutable audit ledger.

-- 1. Canonical private account-level age attestation table
create table if not exists public.trc_account_age_attestations (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  date_of_birth date,
  status text not null check (status in ('attested', 'conflict_pending_review', 'staff_resolved')),
  source text not null check (
    source in (
      'self_declared',
      'migrated_connections',
      'migrated_japa',
      'migrated_both_matched',
      'didit',
      'staff_resolved'
    )
  ),
  verification_status text not null default 'self_declared' check (
    verification_status in ('unverified', 'self_declared', 'staff_reviewed', 'provider_verified')
  ),
  attested_at timestamptz not null default now(),
  locked_at timestamptz not null default now(),
  legacy_sources jsonb not null default '{}'::jsonb check (jsonb_typeof(legacy_sources) = 'object'),
  conflict_reason text,
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trc_age_dob_range_chk check (
    date_of_birth is null
    or (date_of_birth >= date '1900-01-01' and date_of_birth <= current_date)
  ),
  constraint trc_age_dob_required_unless_conflict_chk check (
    status = 'conflict_pending_review' or date_of_birth is not null
  ),
  constraint trc_age_no_self_resolution_chk check (
    resolved_by is null or resolved_by <> user_id
  )
);

create index if not exists idx_trc_age_attestations_conflict_queue
  on public.trc_account_age_attestations (updated_at desc)
  where status = 'conflict_pending_review';

alter table public.trc_account_age_attestations enable row level security;
revoke all on public.trc_account_age_attestations from public, anon, authenticated;
grant all on public.trc_account_age_attestations to service_role;

drop policy if exists trc_account_age_attestations_deny_all on public.trc_account_age_attestations;
create policy trc_account_age_attestations_deny_all
  on public.trc_account_age_attestations
  for all
  to authenticated
  using (false)
  with check (false);

-- Guard against non-service_role edits on canonical age attestations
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
  end if;
  return new;
end;
$$;

drop trigger if exists trg_trc_account_age_attestations_guard on public.trc_account_age_attestations;
create trigger trg_trc_account_age_attestations_guard
  before insert or update on public.trc_account_age_attestations
  for each row
  execute function public.trc_account_age_attestations_guard();

-- 2. Immutable append-only audit log for age attestations, legacy migrations & staff reconciliations
create table if not exists public.trc_account_age_audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  action text not null check (
    action in (
      'self_attested',
      'self_attested_underage',
      'migrated_legacy',
      'conflict_detected',
      'staff_resolved'
    )
  ),
  previous_status text,
  new_status text,
  source text,
  reason text,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_age_audit_logs_user_created
  on public.trc_account_age_audit_logs (user_id, created_at desc);

alter table public.trc_account_age_audit_logs enable row level security;
revoke all on public.trc_account_age_audit_logs from public, anon, authenticated;
grant all on public.trc_account_age_audit_logs to service_role;

drop policy if exists trc_account_age_audit_logs_deny_all on public.trc_account_age_audit_logs;
create policy trc_account_age_audit_logs_deny_all
  on public.trc_account_age_audit_logs
  for all
  to authenticated
  using (false)
  with check (false);

create or replace function public.trc_account_age_audit_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'TRC age audit logs are append-only and cannot be modified or deleted' using errcode = '42501';
end;
$$;

drop trigger if exists trg_trc_account_age_audit_immutable on public.trc_account_age_audit_logs;
create trigger trg_trc_account_age_audit_immutable
  before update or delete on public.trc_account_age_audit_logs
  for each row
  execute function public.trc_account_age_audit_immutable();

-- 3. Update connections_dob_guard() ONLY to allow scoped staff-resolution RPC syncs
--    while keeping underage inserts and direct/service_role UPDATEs strictly locked.
create or replace function public.connections_dob_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.date_of_birth is distinct from old.date_of_birth then
    if coalesce(current_setting('trc.age_staff_sync', true), '') <> '1' then
      raise exception 'Date of birth is locked' using errcode = '42501';
    end if;
  end if;
  if new.date_of_birth > (current_date - interval '18 years')::date then
    raise exception 'Connections is restricted to adults aged 18 and above' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.trc_staff_sync_connections_dob(
  p_user_id uuid,
  p_date_of_birth date,
  p_source text default 'manual'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role'
     and current_user not in ('postgres', 'service_role', 'supabase_admin') then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  perform set_config('trc.age_staff_sync', '1', true);
  insert into public.connections_private_dob (user_id, date_of_birth, source, locked_at)
  values (p_user_id, p_date_of_birth, coalesce(nullif(p_source, ''), 'manual'), now())
  on conflict (user_id) do update
    set date_of_birth = excluded.date_of_birth,
        source = excluded.source;
end;
$$;

revoke all on function public.trc_staff_sync_connections_dob(uuid, date, text) from public, anon, authenticated;
grant execute on function public.trc_staff_sync_connections_dob(uuid, date, text) to service_role;

-- 4. Idempotent backfill reconciling legacy `connections_private_dob` and `japa_players.date_of_birth`
do $$
declare
  rec record;
begin
  for rec in
    select
      coalesce(c.user_id, j.trc_user_id) as user_id,
      c.date_of_birth as conn_dob,
      c.locked_at as conn_locked_at,
      j.date_of_birth as japa_dob,
      j.age_attested_at as japa_attested_at
    from public.connections_private_dob c
    full outer join (
      select trc_user_id, date_of_birth, age_attested_at
      from public.japa_players
      where date_of_birth is not null
    ) j on j.trc_user_id = c.user_id
    where coalesce(c.user_id, j.trc_user_id) is not null
  loop
    if exists (select 1 from public.trc_account_age_attestations a where a.user_id = rec.user_id) then
      continue;
    end if;

    if rec.conn_dob is not null and rec.japa_dob is not null and rec.conn_dob <> rec.japa_dob then
      -- Conflicting legacy DOBs: NEVER pick the adult date; block for audited staff review
      insert into public.trc_account_age_attestations (
        user_id,
        date_of_birth,
        status,
        source,
        verification_status,
        attested_at,
        locked_at,
        legacy_sources,
        conflict_reason
      ) values (
        rec.user_id,
        null,
        'conflict_pending_review',
        'migrated_both_matched',
        'unverified',
        coalesce(least(rec.conn_locked_at, rec.japa_attested_at), now()),
        now(),
        jsonb_build_object(
          'connections_private_dob', rec.conn_dob::text,
          'japa_players_dob', rec.japa_dob::text,
          'detected_at', now()::text
        ),
        'Legacy Connections and JAPA date_of_birth records disagree; staff reconciliation required.'
      );

      insert into public.trc_account_age_audit_logs (
        user_id, action, previous_status, new_status, source, reason, metadata
      ) values (
        rec.user_id,
        'conflict_detected',
        null,
        'conflict_pending_review',
        'migration_20261392',
        'Legacy Connections and JAPA DOB records disagree',
        jsonb_build_object('has_connections_dob', true, 'has_japa_dob', true)
      );
    elsif rec.conn_dob is not null and rec.japa_dob is not null then
      insert into public.trc_account_age_attestations (
        user_id, date_of_birth, status, source, verification_status, attested_at, locked_at, legacy_sources
      ) values (
        rec.user_id,
        rec.conn_dob,
        'attested',
        'migrated_both_matched',
        'self_declared',
        coalesce(least(rec.conn_locked_at, rec.japa_attested_at), now()),
        coalesce(least(rec.conn_locked_at, rec.japa_attested_at), now()),
        jsonb_build_object('connections_private_dob', true, 'japa_players_dob', true)
      );

      insert into public.trc_account_age_audit_logs (
        user_id, action, previous_status, new_status, source, reason
      ) values (
        rec.user_id, 'migrated_legacy', null, 'attested', 'migrated_both_matched',
        'Matched Connections and JAPA legacy DOB reconciled automatically'
      );
    elsif rec.conn_dob is not null then
      insert into public.trc_account_age_attestations (
        user_id, date_of_birth, status, source, verification_status, attested_at, locked_at, legacy_sources
      ) values (
        rec.user_id,
        rec.conn_dob,
        'attested',
        'migrated_connections',
        'self_declared',
        coalesce(rec.conn_locked_at, now()),
        coalesce(rec.conn_locked_at, now()),
        jsonb_build_object('connections_private_dob', true)
      );

      insert into public.trc_account_age_audit_logs (
        user_id, action, previous_status, new_status, source, reason
      ) values (
        rec.user_id, 'migrated_legacy', null, 'attested', 'migrated_connections',
        'Imported existing Connections DOB into canonical age attestation'
      );
    elsif rec.japa_dob is not null then
      insert into public.trc_account_age_attestations (
        user_id, date_of_birth, status, source, verification_status, attested_at, locked_at, legacy_sources
      ) values (
        rec.user_id,
        rec.japa_dob,
        'attested',
        'migrated_japa',
        'self_declared',
        coalesce(rec.japa_attested_at, now()),
        coalesce(rec.japa_attested_at, now()),
        jsonb_build_object('japa_players_dob', true)
      );

      insert into public.trc_account_age_audit_logs (
        user_id, action, previous_status, new_status, source, reason
      ) values (
        rec.user_id, 'migrated_legacy', null, 'attested', 'migrated_japa',
        'Imported existing JAPA DOB (adult or locked underage) into canonical age attestation'
      );
    end if;
  end loop;
end;
$$;

-- 5. Explicit opt-in public discovery flag for safe non-adult Connections Events, Requests & Activities
alter table public.connections_requests
  add column if not exists public_preview boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'connections_requests_public_preview_safe_chk'
      and conrelid = 'public.connections_requests'::regclass
  ) then
    alter table public.connections_requests
      add constraint connections_requests_public_preview_safe_chk check (
        not public_preview
        or (
          visibility = 'all_eligible'
          and audience = 'any'
          and category not in ('req_casual', 'req_fwb', 'req_swinging')
        )
      );
  end if;
end;
$$;

create index if not exists idx_connections_requests_public_preview
  on public.connections_requests (published_at desc)
  where public_preview = true and status = 'published';

alter table public.connections_activities
  add column if not exists public_preview boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'connections_activities_public_preview_safe_chk'
      and conrelid = 'public.connections_activities'::regclass
  ) then
    alter table public.connections_activities
      add constraint connections_activities_public_preview_safe_chk check (
        not public_preview or audience = 'any'
      );
  end if;
end;
$$;

create index if not exists idx_connections_activities_public_preview
  on public.connections_activities (starts_at asc)
  where public_preview = true and status in ('open', 'full');
