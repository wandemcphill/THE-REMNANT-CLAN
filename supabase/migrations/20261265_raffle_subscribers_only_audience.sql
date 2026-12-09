-- PRD 6.4: Mumcy can restrict any raffle to verified subscribers.
-- Enforce at ticket insert so every buy path (RPC or otherwise) is covered.

alter table public.trc_raffle_draws
  add column if not exists audience_scope text not null default 'all';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'trc_raffle_draws_audience_scope_check'
      and conrelid = 'public.trc_raffle_draws'::regclass
  ) then
    alter table public.trc_raffle_draws
      add constraint trc_raffle_draws_audience_scope_check
      check (audience_scope = any (array['all'::text, 'subscribers_only'::text]));
  end if;
end
$$;

alter table public.trc_raffle_templates
  add column if not exists audience_scope text not null default 'all';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'trc_raffle_templates_audience_scope_check'
      and conrelid = 'public.trc_raffle_templates'::regclass
  ) then
    alter table public.trc_raffle_templates
      add constraint trc_raffle_templates_audience_scope_check
      check (audience_scope = any (array['all'::text, 'subscribers_only'::text]));
  end if;
end
$$;

create or replace function private.trc_raffle_guard_ticket_audience()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_scope text;
  v_is_sub boolean;
  v_role text;
begin
  select d.audience_scope
    into v_scope
  from public.trc_raffle_draws d
  where d.id = new.draw_id;

  if coalesce(v_scope, 'all') <> 'subscribers_only' then
    return new;
  end if;

  select p.is_subscriber, p.role::text
    into v_is_sub, v_role
  from public.profiles p
  where p.id = new.user_id;

  if coalesce(v_is_sub, false)
     or v_role in ('mumcy_imisi', 'chief_moderator') then
    return new;
  end if;

  raise exception 'This raffle is exclusively for Mumcy Imisi Subscribers'
    using errcode = 'P0001';
end;
$$;

drop trigger if exists trc_raffle_tickets_audience_guard on public.trc_raffle_tickets;
create trigger trc_raffle_tickets_audience_guard
  before insert on public.trc_raffle_tickets
  for each row
  execute function private.trc_raffle_guard_ticket_audience();

create or replace function public.trc_raffle_set_audience_scope(
  p_draw_id uuid,
  p_audience_scope text
)
returns public.trc_raffle_draws
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws;
  v_scope text := lower(trim(coalesce(p_audience_scope, '')));
begin
  if not private.is_platform_owner() then
    raise exception 'only owner can set raffle audience_scope';
  end if;
  if v_scope not in ('all', 'subscribers_only') then
    raise exception 'audience_scope must be all or subscribers_only';
  end if;

  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if not found then
    raise exception 'draw not found';
  end if;
  if v_draw.config_frozen then
    raise exception 'audience_scope frozen after first ticket purchase';
  end if;

  update public.trc_raffle_draws
  set audience_scope = v_scope
  where id = p_draw_id
  returning * into v_draw;

  return v_draw;
end;
$$;

revoke all on function public.trc_raffle_set_audience_scope(uuid, text) from public, anon;
grant execute on function public.trc_raffle_set_audience_scope(uuid, text) to authenticated, service_role;
