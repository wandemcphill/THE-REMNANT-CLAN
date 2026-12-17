-- Sticker favourites + recents, and sticker messages for live chat, arena/Tycoon chat, recap comments
-- and post comments.
--
-- Presentation/social only: no wallet, ledger, purchase or gift RPC is touched.
--
--   * trc_user_sticker_favourites / trc_user_sticker_recents: per-member lists, RLS own rows only.
--   * sticker_id on live_chat_messages, trc_arena_chat_messages (also Tycoon chat), trc_recap_comments
--     and post_comments, with a BEFORE INSERT guard that enforces the same rule as the DM send route:
--     the sticker must be approved, its pack published, and the pack free or owned by the author.
--     Several of these tables are written straight from the browser under RLS, so the rule has to live
--     in the database, not only in an API route.
-- Idempotent.

create table if not exists public.trc_user_sticker_favourites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  sticker_id uuid not null references public.trc_stickers(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, sticker_id)
);

create table if not exists public.trc_user_sticker_recents (
  user_id uuid not null references public.profiles(id) on delete cascade,
  sticker_id uuid not null references public.trc_stickers(id) on delete cascade,
  use_count integer not null default 1 check (use_count >= 1),
  last_used_at timestamptz not null default now(),
  primary key (user_id, sticker_id)
);

create index if not exists idx_trc_user_sticker_recents_user_recent
  on public.trc_user_sticker_recents (user_id, last_used_at desc);

alter table public.trc_user_sticker_favourites enable row level security;
alter table public.trc_user_sticker_recents enable row level security;

revoke all on public.trc_user_sticker_favourites from public, anon;
revoke all on public.trc_user_sticker_recents from public, anon;
grant select, insert, delete on public.trc_user_sticker_favourites to authenticated;
grant select, insert, update, delete on public.trc_user_sticker_recents to authenticated;
grant all on public.trc_user_sticker_favourites to service_role;
grant all on public.trc_user_sticker_recents to service_role;

drop policy if exists trc_user_sticker_favourites_own on public.trc_user_sticker_favourites;
create policy trc_user_sticker_favourites_own on public.trc_user_sticker_favourites
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists trc_user_sticker_recents_own on public.trc_user_sticker_recents;
create policy trc_user_sticker_recents_own on public.trc_user_sticker_recents
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Can this member send this sticker? Same rule as /api/messages/threads/[threadId]/send.
create or replace function public.trc_can_use_sticker(p_user uuid, p_sticker uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.trc_stickers s
    join public.trc_sticker_packs p on p.id = s.pack_id
    where s.id = p_sticker
      and s.approval_status = 'approved'
      and p.status = 'published'
      and (
        p.is_free
        or p.price_trc = 0
        or exists (
          select 1 from public.trc_user_sticker_packs up
          where up.user_id = p_user and up.pack_id = p.id and up.revoked_at is null
        )
      )
  );
$$;

revoke all on function public.trc_can_use_sticker(uuid, uuid) from public, anon, authenticated;
grant execute on function public.trc_can_use_sticker(uuid, uuid) to service_role;

-- Generic BEFORE INSERT guard. TG_ARGV[0] names the author column of the table.
create or replace function public.trc_guard_chat_sticker()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new);
  v_sticker uuid := nullif(v_row ->> 'sticker_id', '')::uuid;
  v_author uuid := nullif(v_row ->> TG_ARGV[0], '')::uuid;
  v_phrase text;
begin
  if v_sticker is null then
    return new;
  end if;
  if v_author is null or not public.trc_can_use_sticker(v_author, v_sticker) then
    raise exception 'Sticker is not available to this member' using errcode = '42501';
  end if;
  -- Sticker messages keep a readable text fallback (and satisfy the body length checks).
  if coalesce(btrim(new.body), '') = '' then
    select s.phrase into v_phrase from public.trc_stickers s where s.id = v_sticker;
    new.body := left(coalesce(v_phrase, 'Sticker'), 120);
  end if;
  return new;
end;
$$;

revoke all on function public.trc_guard_chat_sticker() from public, anon, authenticated;

do $$
declare
  v_target record;
begin
  for v_target in
    select * from (values
      ('live_chat_messages', 'user_id'),
      ('trc_arena_chat_messages', 'user_id'),
      ('trc_recap_comments', 'user_id'),
      ('post_comments', 'author_id')
    ) as t(tbl, author_col)
  loop
    if to_regclass('public.' || v_target.tbl) is null then
      continue;
    end if;
    execute format(
      'alter table public.%I add column if not exists sticker_id uuid references public.trc_stickers(id) on delete set null',
      v_target.tbl
    );
    execute format('drop trigger if exists trc_guard_chat_sticker_trg on public.%I', v_target.tbl);
    execute format(
      'create trigger trc_guard_chat_sticker_trg before insert on public.%I for each row execute function public.trc_guard_chat_sticker(%L)',
      v_target.tbl,
      v_target.author_col
    );
  end loop;
end $$;
