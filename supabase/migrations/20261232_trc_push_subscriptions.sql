create table if not exists public.trc_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  disabled_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.trc_push_subscriptions enable row level security;
grant select, insert, update, delete on public.trc_push_subscriptions to authenticated;

drop policy if exists trc_push_subscriptions_own on public.trc_push_subscriptions;
create policy trc_push_subscriptions_own
  on public.trc_push_subscriptions
  for all
  to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()))
  with check ((select auth.uid()) = user_id);
