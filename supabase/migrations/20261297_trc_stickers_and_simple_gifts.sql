-- =============================================================================
-- 20261297: TRC Nigerian Slang Sticker Marketplace, Pack Gifting,
-- Simple Player Appreciation Gifts & Audited Gifter Tier Integration
-- =============================================================================

-- 1. Sticker Categories (15 Initial Curated Collections)
create table if not exists public.trc_sticker_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.trc_sticker_categories enable row level security;
revoke all on public.trc_sticker_categories from public;
grant select on public.trc_sticker_categories to anon, authenticated;
grant all on public.trc_sticker_categories to service_role;

drop policy if exists trc_sticker_categories_select on public.trc_sticker_categories;
create policy trc_sticker_categories_select on public.trc_sticker_categories
  for select to anon, authenticated
  using (is_active = true or (select private.is_staff()));

drop policy if exists trc_sticker_categories_admin_write on public.trc_sticker_categories;
create policy trc_sticker_categories_admin_write on public.trc_sticker_categories
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- 2. Sticker Packs (Permanent Ownership Model + Lifecycle Control)
create table if not exists public.trc_sticker_packs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text not null default '',
  category_id uuid not null references public.trc_sticker_categories(id) on delete restrict,
  cover_asset_url text not null,
  price_trc numeric(24, 4) not null default 0 check (price_trc >= 0),
  is_free boolean not null default false,
  is_giftable boolean not null default true,
  is_limited_edition boolean not null default false,
  status text not null default 'published'
    check (status in ('draft', 'in_review', 'published', 'retired')),
  version integer not null default 1 check (version >= 1),
  published_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.trc_sticker_packs enable row level security;
revoke all on public.trc_sticker_packs from public;
grant select on public.trc_sticker_packs to anon, authenticated;
grant all on public.trc_sticker_packs to service_role;

drop policy if exists trc_sticker_packs_select on public.trc_sticker_packs;
create policy trc_sticker_packs_select on public.trc_sticker_packs
  for select to anon, authenticated
  using (status = 'published' or (select private.is_staff()));

drop policy if exists trc_sticker_packs_admin_write on public.trc_sticker_packs;
create policy trc_sticker_packs_admin_write on public.trc_sticker_packs
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- 3. Individual Stickers (Full Metadata & Cultural Verification Governance)
create table if not exists public.trc_stickers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  phrase text not null,
  asset_url text not null,
  meaning text not null default '',
  example_usage text not null default '',
  language text not null default 'Nigerian Pidgin',
  regional_origin text,
  variant_spellings text[] not null default '{}',
  search_tags text[] not null default '{}',
  category_id uuid not null references public.trc_sticker_categories(id) on delete restrict,
  pack_id uuid not null references public.trc_sticker_packs(id) on delete cascade,
  moderation_class text not null default 'all_ages'
    check (moderation_class in ('all_ages', 'mild_banter', 'restricted')),
  cultural_verification_status text not null default 'pending_native_review'
    check (cultural_verification_status in ('editorial_verified', 'pending_native_review', 'native_verified')),
  source_notes text not null default '',
  licence_info text not null default 'Original TRC Illustration (Proprietary TRC Rights)',
  approval_status text not null default 'approved'
    check (approval_status in ('draft', 'in_review', 'approved', 'rejected', 'retired')),
  version integer not null default 1 check (version >= 1),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_trc_stickers_pack on public.trc_stickers (pack_id, approval_status);
create index if not exists idx_trc_stickers_cat on public.trc_stickers (category_id, approval_status);

alter table public.trc_stickers enable row level security;
revoke all on public.trc_stickers from public;
grant select on public.trc_stickers to anon, authenticated;
grant all on public.trc_stickers to service_role;

drop policy if exists trc_stickers_select on public.trc_stickers;
create policy trc_stickers_select on public.trc_stickers
  for select to anon, authenticated
  using (approval_status = 'approved' or (select private.is_staff()));

drop policy if exists trc_stickers_admin_write on public.trc_stickers;
create policy trc_stickers_admin_write on public.trc_stickers
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- 4. Permanent Sticker Pack Ownership (No per-use billing)
create table if not exists public.trc_user_sticker_packs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  pack_id uuid not null references public.trc_sticker_packs(id) on delete restrict,
  acquired_via text not null check (acquired_via in ('free_claim', 'self_purchase', 'gift_received')),
  gifted_by_user_id uuid references public.profiles(id) on delete set null,
  gift_id uuid,
  ledger_transaction_id uuid references public.trc_coin_transactions(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, pack_id)
);

create index if not exists idx_trc_user_sticker_packs_active
  on public.trc_user_sticker_packs (user_id)
  where revoked_at is null;

alter table public.trc_user_sticker_packs enable row level security;
revoke all on public.trc_user_sticker_packs from public, anon, authenticated;
grant select on public.trc_user_sticker_packs to authenticated;
grant all on public.trc_user_sticker_packs to service_role;

drop policy if exists trc_user_sticker_packs_select on public.trc_user_sticker_packs;
create policy trc_user_sticker_packs_select on public.trc_user_sticker_packs
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

-- 5. Simple Player Appreciation Gift Catalogue (Static illustrated cards, zero withdrawable cashout)
create table if not exists public.trc_simple_gift_catalog (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text not null default '',
  asset_url text not null,
  price_trc numeric(24, 4) not null check (price_trc > 0),
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.trc_simple_gift_catalog enable row level security;
revoke all on public.trc_simple_gift_catalog from public;
grant select on public.trc_simple_gift_catalog to anon, authenticated;
grant all on public.trc_simple_gift_catalog to service_role;

drop policy if exists trc_simple_gift_catalog_select on public.trc_simple_gift_catalog;
create policy trc_simple_gift_catalog_select on public.trc_simple_gift_catalog
  for select to anon, authenticated
  using (is_active = true or (select private.is_staff()));

drop policy if exists trc_simple_gift_catalog_admin_write on public.trc_simple_gift_catalog;
create policy trc_simple_gift_catalog_admin_write on public.trc_simple_gift_catalog
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- 6. Extend Canonical public.trc_gifts for Simple Gifts, Sticker-Pack Gifts & Refund Reversals
alter table public.trc_gifts
  add column if not exists gift_kind text not null default 'classic_split',
  add column if not exists simple_gift_item_id uuid references public.trc_simple_gift_catalog(id) on delete set null,
  add column if not exists sticker_pack_id uuid references public.trc_sticker_packs(id) on delete set null,
  add column if not exists context_type text,
  add column if not exists context_id text,
  add column if not exists status text not null default 'delivered',
  add column if not exists refunded_at timestamptz,
  add column if not exists refund_ledger_transaction_id uuid references public.trc_coin_transactions(id) on delete set null,
  add column if not exists refund_reason text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'trc_gifts_gift_kind_chk') then
    alter table public.trc_gifts
      add constraint trc_gifts_gift_kind_chk
      check (gift_kind in ('classic_split', 'simple_appreciation', 'sticker_pack_gift'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'trc_gifts_status_chk') then
    alter table public.trc_gifts
      add constraint trc_gifts_status_chk
      check (status in ('delivered', 'refunded', 'reversed'));
  end if;
end $$;

-- Classic split gifts inserted via trc_send_gift automatically credit Gifter Tier spend once
create or replace function private.record_classic_gift_tier_spend()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.gift_kind = 'classic_split'
     and new.status = 'delivered'
     and new.sender_user_id <> new.beneficiary_profile_id
     and new.gross_amount > 0 then
    insert into public.trc_gifter_spend_events (user_id, gift_id, event_kind, amount_trc)
    values (new.sender_user_id, new.id, 'gift_completed', new.gross_amount)
    on conflict (gift_id, event_kind) do nothing;

    perform public.trc_recompute_gifter_tier(new.sender_user_id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_trc_gifts_classic_tier_spend on public.trc_gifts;
create trigger trg_trc_gifts_classic_tier_spend
  after insert on public.trc_gifts
  for each row execute function private.record_classic_gift_tier_spend();

-- 7. Seed 15 Categories, 8 Packs, 57 Stickers & 12 Simple Gifts
do $$
declare
  v_cats jsonb := $json$[
    {"slug":"naija-classics","name":"Naija Classics","desc":"Timeless everyday Nigerian expressions recognised across generations.","so":1},
    {"slug":"pidgin-palace","name":"Pidgin Palace","desc":"Sharp Nigerian Pidgin punchlines for game rooms and chats.","so":2},
    {"slug":"yoruba-street-talk","name":"Yoruba Street Talk","desc":"Expressive Yoruba phrases reviewed with native speakers.","so":3},
    {"slug":"igbo-expressions","name":"Igbo Expressions","desc":"Vibrant Igbo expressions reviewed with native speakers.","so":4},
    {"slug":"hausa-expressions","name":"Hausa Expressions","desc":"Northern Nigerian Hausa expressions reviewed with native speakers.","so":5},
    {"slug":"other-regional","name":"Other Nigerian Regional Expressions","desc":"Efik, Ibibio, Edo, Tiv, Urhobo and cross-regional sayings.","so":6},
    {"slug":"gen-z-naija","name":"Gen Z Naija","desc":"Fast-moving youth pop culture and social banter phrases.","so":7},
    {"slug":"respect-and-hype","name":"Respect and Hype","desc":"Show respect, hype winners, and applaud clutch plays.","so":8},
    {"slug":"friendly-roast","name":"Friendly Roast","desc":"Playful teasing after captures and close finishes.","so":9},
    {"slug":"football-banter","name":"Football Banter","desc":"Matchday energy, bragging rights, and tactical banter.","so":10},
    {"slug":"wahala-collection","name":"Wahala Collection","desc":"Dramatic moments, misdirections, and shock reveals.","so":11},
    {"slug":"hustle-and-lifestyle","name":"Hustle and Lifestyle","desc":"Soft life, daily grind, and winning mindset.","so":12},
    {"slug":"love-and-friendship","name":"Love and Friendship","desc":"Warm vibes, brotherhood, sisterhood, and alliance building.","so":13},
    {"slug":"celebration-and-appreciation","name":"Celebration and Appreciation","desc":"Cheers, milestones, and thank-you reactions.","so":14},
    {"slug":"premium-limited-editions","name":"Premium Limited Editions","desc":"Special collector TRC Obsidian Gold editions.","so":15}
  ]$json$;
  v_packs jsonb := $json$[
    {"slug":"starter-reactions","title":"TRC Starter Reactions","desc":"Free platform-wide reaction stickers for Chase, Arena, and DMs.","cat":"respect-and-hype","price":0,"free":true,"giftable":false,"limited":false,"cover":"/stickers/trc/react-fire.svg"},
    {"slug":"naija-classics-vol-1","title":"Naija Classics Vol. 1","desc":"Beloved Nigerian classics for everyday banter and victory calls.","cat":"naija-classics","price":200,"free":false,"giftable":true,"limited":false,"cover":"/stickers/trc/you-too-much.svg"},
    {"slug":"pidgin-palace-vol-1","title":"Pidgin Palace Vol. 1","desc":"Expressive Pidgin reactions built for Chase captures and misdirections.","cat":"pidgin-palace","price":250,"free":false,"giftable":true,"limited":false,"cover":"/stickers/trc/e-choke.svg"},
    {"slug":"yoruba-street-talk-vol-1","title":"Yoruba Street Talk Vol. 1","desc":"Street-smart Yoruba idioms and hype phrases (curated with review workflow).","cat":"yoruba-street-talk","price":250,"free":false,"giftable":true,"limited":false,"cover":"/stickers/trc/soro-soke.svg"},
    {"slug":"igbo-regional-gems-vol-1","title":"Indigenous & Regional Gems Vol. 1","desc":"Igbo, Hausa, Efik/Ibibio and cross-regional Nigerian phrases.","cat":"igbo-expressions","price":300,"free":false,"giftable":true,"limited":false,"cover":"/stickers/trc/achalugo.svg"},
    {"slug":"genz-wahala-roast-vol-1","title":"Gen Z, Wahala & Friendly Roast","desc":"High-energy banter, shock captures, and playful roasts.","cat":"gen-z-naija","price":300,"free":false,"giftable":true,"limited":false,"cover":"/stickers/trc/no-gree-for-anybody.svg"},
    {"slug":"football-hustle-love-vol-1","title":"Hustle, Banter & Friendship","desc":"Lifestyle classics spanning Soft Life, Japa, Packaging, and HOH vibes.","cat":"hustle-and-lifestyle","price":250,"free":false,"giftable":true,"limited":false,"cover":"/stickers/trc/soft-life.svg"},
    {"slug":"trc-gold-limited-ed","title":"TRC Gold Crown Collector Pack","desc":"Limited Obsidian Gold edition celebrating champions and big moments.","cat":"premium-limited-editions","price":400,"free":false,"giftable":true,"limited":true,"cover":"/stickers/trc/aura.svg"}
  ]$json$;
  v_stickers jsonb := $json$[
    {"slug":"react-thumbs-up","phrase":"Solid!","pack":"starter-reactions","cat":"respect-and-hype","lang":"English","mean":"Quick thumbs-up approval reaction.","ex":"Solid pick right there!","vars":["Thumbs Up"],"tags":["thumbs","up","like","nice"],"ver":"editorial_verified"},
    {"slug":"react-thumbs-down","phrase":"Not That!","pack":"starter-reactions","cat":"friendly-roast","lang":"English","mean":"Playful thumbs-down reaction.","ex":"Nope, wrong trap!","vars":["Thumbs Down"],"tags":["thumbs","down","nope"],"ver":"editorial_verified"},
    {"slug":"react-laugh","phrase":"Haha!","pack":"starter-reactions","cat":"celebration-and-appreciation","lang":"English","mean":"Good-natured laughter reaction.","ex":"Haha you fell for my bluff!","vars":["LOL","Laugh"],"tags":["laugh","haha","lol"],"ver":"editorial_verified"},
    {"slug":"react-shock","phrase":"Whoa!","pack":"starter-reactions","cat":"wahala-collection","lang":"English","mean":"Surprise shock reaction after a twist.","ex":"Whoa, double capture!","vars":["Shock","Shook"],"tags":["shock","whoa","omg"],"ver":"editorial_verified"},
    {"slug":"react-fire","phrase":"On Fire!","pack":"starter-reactions","cat":"respect-and-hype","lang":"English","mean":"Fire hype reaction for hot streaks.","ex":"Three captures in a row — on fire!","vars":["Fire"],"tags":["fire","hot","streak"],"ver":"editorial_verified"},
    {"slug":"react-praise","phrase":"Big Respect!","pack":"starter-reactions","cat":"celebration-and-appreciation","lang":"English","mean":"Appreciation applause reaction.","ex":"Big respect to the finalist.","vars":["Praise","Clap"],"tags":["praise","clap","respect"],"ver":"editorial_verified"},
    {"slug":"react-tease","phrase":"Caught You!","pack":"starter-reactions","cat":"friendly-roast","lang":"English","mean":"Playful teasing after reading a bluff.","ex":"Caught you in the hot seat!","vars":["Gotcha"],"tags":["tease","caught","chase"],"ver":"editorial_verified"},
    {"slug":"react-ggs","phrase":"Good Game","pack":"starter-reactions","cat":"love-and-friendship","lang":"English","mean":"Respectful end-of-match handshake salute.","ex":"Good game everyone, rematch soon.","vars":["GG"],"tags":["gg","respect","handshake"],"ver":"editorial_verified"},
    {"slug":"you-too-much","phrase":"You too much","pack":"naija-classics-vol-1","cat":"respect-and-hype","lang":"Nigerian Pidgin","mean":"High praise meaning you did wonderfully or impressed everyone.","ex":"You too much! Nobody expected that answer.","vars":["U too much"],"tags":["praise","respect","classic"],"ver":"editorial_verified"},
    {"slug":"my-oga-at-the-top","phrase":"My oga at the top","pack":"naija-classics-vol-1","cat":"respect-and-hype","lang":"Nigerian Pidgin","mean":"Playful or respectful salute to someone leading or in charge.","ex":"Respect to the leaderboard leader — my oga at the top!","vars":["Oga at the top"],"tags":["oga","boss","leader"],"ver":"editorial_verified"},
    {"slug":"gbam","phrase":"Gbam","pack":"naija-classics-vol-1","cat":"naija-classics","lang":"Nigerian slang / Yoruba origin (pending native review)","mean":"Used to express emphatic agreement — 'exact hit' or 'spot on'.","ex":"That was the exact answer — gbam!","vars":["Gbaam"],"tags":["exact","agree","spot on"],"ver":"pending_native_review"},
    {"slug":"no-wahala","phrase":"No wahala","pack":"naija-classics-vol-1","cat":"love-and-friendship","lang":"Nigerian Pidgin","mean":"No problem, no trouble, all is calm.","ex":"No wahala, next stage is ours.","vars":["No problem"],"tags":["calm","peace","ok"],"ver":"editorial_verified"},
    {"slug":"wetin","phrase":"Wetin?","pack":"naija-classics-vol-1","cat":"pidgin-palace","lang":"Nigerian Pidgin","mean":"'What?' or 'What happened?' — puzzled surprise.","ex":"How did three chasers pick Option D? Wetin?","vars":["Wetin happen"],"tags":["what","confused"],"ver":"editorial_verified"},
    {"slug":"i-sabi","phrase":"I sabi","pack":"naija-classics-vol-1","cat":"respect-and-hype","lang":"Nigerian Pidgin","mean":"'I know it well' / 'I am skilled at this'.","ex":"Don't test me on Nigerian history, I sabi!","vars":["Me sabi"],"tags":["know","smart"],"ver":"editorial_verified"},
    {"slug":"shine-your-eye","phrase":"Shine your eye","pack":"naija-classics-vol-1","cat":"friendly-roast","lang":"Nigerian Pidgin","mean":"Stay sharp and alert so nobody tricks or captures you.","ex":"Shine your eye on this hot-seat question!","vars":["Shine ya eye"],"tags":["alert","careful"],"ver":"editorial_verified"},
    {"slug":"woto-woto","phrase":"Woto woto","pack":"naija-classics-vol-1","cat":"football-banter","lang":"Nigerian Pidgin / Pop Slang","mean":"Thoroughly or decisively outplaying an opponent (pending native verification).","ex":"That scoreboard win was pure woto woto banter!","vars":["Woto-woto"],"tags":["win","football"],"ver":"pending_native_review"},
    {"slug":"e-choke","phrase":"E choke","pack":"pidgin-palace-vol-1","cat":"respect-and-hype","lang":"Nigerian Pidgin","mean":"Expression of astonishment when a win or moment feels overwhelming.","ex":"Four captures in Stage 1 — e choke!","vars":["E chok"],"tags":["shock","hype"],"ver":"editorial_verified"},
    {"slug":"shey-you-dey-whine-me","phrase":"Shey you dey whine me?","pack":"pidgin-palace-vol-1","cat":"wahala-collection","lang":"Nigerian Pidgin","mean":"'Are you kidding / teasing me?' — playful disbelief.","ex":"Picked wrong on purpose? Shey you dey whine me?","vars":["Dey whine me?"],"tags":["tease","disbelief"],"ver":"editorial_verified"},
    {"slug":"dey-play","phrase":"Dey play","pack":"pidgin-palace-vol-1","cat":"friendly-roast","lang":"Nigerian Pidgin","mean":"Playful warning meaning 'Keep joking around and find out'.","ex":"Thinks nobody will catch him — dey play!","vars":["Just dey play"],"tags":["tease","warning"],"ver":"editorial_verified"},
    {"slug":"e-don-cast","phrase":"E don cast","pack":"pidgin-palace-vol-1","cat":"wahala-collection","lang":"Nigerian Pidgin","mean":"The secret or bluff has been exposed.","ex":"Every chaser spotted the trick — e don cast!","vars":["Don cast"],"tags":["exposed","caught"],"ver":"editorial_verified"},
    {"slug":"take-am-play","phrase":"Take am play","pack":"pidgin-palace-vol-1","cat":"friendly-roast","lang":"Nigerian Pidgin","mean":"Playful caution not to underestimate someone.","ex":"Don't underestimate this challenger — take am play!","vars":["Carry am play"],"tags":["careful","banter"],"ver":"editorial_verified"},
    {"slug":"yawa-don-gas","phrase":"Yawa don gas","pack":"pidgin-palace-vol-1","cat":"wahala-collection","lang":"Nigerian Pidgin","mean":"Trouble has escalated / sudden drama in the room.","ex":"Three chasers locked the same capture — yawa don gas!","vars":["Yawa gas"],"tags":["drama","trouble"],"ver":"editorial_verified"},
    {"slug":"if-e-reach-your-turn","phrase":"If e reach your turn","pack":"pidgin-palace-vol-1","cat":"friendly-roast","lang":"Nigerian Pidgin","mean":"Playful dare inviting the other player to do better on their turn.","ex":"If e reach your turn, answer faster than that!","vars":["Reach your turn"],"tags":["dare","challenge"],"ver":"editorial_verified"},
    {"slug":"no-be-juju-be-dat","phrase":"No be juju be dat","pack":"pidgin-palace-vol-1","cat":"wahala-collection","lang":"Nigerian Pidgin","mean":"Joking astonishment at an uncanny prediction.","ex":"Predicted my exact mistake three times? No be juju be dat?","vars":["No be juju be that"],"tags":["mindread","prediction"],"ver":"editorial_verified"},
    {"slug":"die-am","phrase":"Die am","pack":"pidgin-palace-vol-1","cat":"friendly-roast","lang":"Nigerian Pidgin / Street Slang","mean":"Drop the issue, let it go, or finish a round decisively (pending review).","ex":"Stage 1 is over, die am and focus on the Final.","vars":["Die matter"],"tags":["drop it","move on"],"ver":"pending_native_review"},
    {"slug":"iskelebe-ti-o-lele","phrase":"Iskelebe ti o lele","pack":"yoruba-street-talk-vol-1","cat":"yoruba-street-talk","lang":"Yoruba (pending native review)","mean":"Owner-submitted Yoruba expression pending native-speaker spelling and meaning verification.","ex":"Pending verified usage example.","vars":["Iskelebe"],"tags":["yoruba","pending-review"],"ver":"pending_native_review"},
    {"slug":"wagbayi","phrase":"Wagbayi","pack":"yoruba-street-talk-vol-1","cat":"yoruba-street-talk","lang":"Yoruba / Lagos Slang (pending native review)","mean":"Expressive approval / acknowledgment pending native verification.","ex":"Pending verified usage example.","vars":["Wa gbayi"],"tags":["yoruba","hype"],"ver":"pending_native_review"},
    {"slug":"omo","phrase":"Omo","pack":"yoruba-street-talk-vol-1","cat":"naija-classics","lang":"Yoruba origin / Nationwide Nigerian Slang","mean":"All-purpose exclamation of surprise, awe, fatigue, or amazement.","ex":"Omo! That sudden-death round had me shaking.","vars":["Omoo"],"tags":["shock","awe"],"ver":"editorial_verified"},
    {"slug":"o-por","phrase":"O por / Opo","pack":"yoruba-street-talk-vol-1","cat":"yoruba-street-talk","lang":"Yoruba (pending native review)","mean":"Literally 'It is plentiful / abundant'; formal orthography pending native verification.","ex":"O por! Look at all those leaderboard points.","vars":["Opo","O po"],"tags":["plenty","yoruba"],"ver":"pending_native_review"},
    {"slug":"soro-soke","phrase":"Soro soke","pack":"yoruba-street-talk-vol-1","cat":"yoruba-street-talk","lang":"Yoruba","mean":"'Speak up' or 'Make your voice heard clearly'.","ex":"Speak up in chat — Soro soke!","vars":["Soro soke werey"],"tags":["speak","voice","yoruba"],"ver":"editorial_verified"},
    {"slug":"pressure-ti-wa","phrase":"Pressure ti wa","pack":"yoruba-street-talk-vol-1","cat":"yoruba-street-talk","lang":"Yoruba / Mixed Nigerian Slang (pending native review)","mean":"Signals mounting tension or competitive pressure (pending native review).","ex":"Sudden death tied at 28-28 — pressure ti wa!","vars":["Pressure wa"],"tags":["tension","clutch"],"ver":"pending_native_review"},
    {"slug":"ganusi","phrase":"Ganusi","pack":"yoruba-street-talk-vol-1","cat":"yoruba-street-talk","lang":"Yoruba Street Slang (pending native review)","mean":"Owner-submitted expression pending native-speaker verification.","ex":"Pending verified usage example.","vars":["Ganu si"],"tags":["yoruba","pending-review"],"ver":"pending_native_review"},
    {"slug":"achalugo","phrase":"Achalugo","pack":"igbo-regional-gems-vol-1","cat":"igbo-expressions","lang":"Igbo (pending native review)","mean":"Celebrated Igbo honorific/compliment pending native verification.","ex":"Pending verified usage example.","vars":["Achalugom"],"tags":["igbo","compliment"],"ver":"pending_native_review"},
    {"slug":"mbok","phrase":"Mbok","pack":"igbo-regional-gems-vol-1","cat":"other-regional","lang":"Efik / Ibibio","mean":"'Please' or an earnest polite appeal in Efik/Ibibio (pending native dialect check).","ex":"Mbok, don't capture me on the final question!","vars":["Mboook"],"tags":["efik","ibibio","please"],"ver":"pending_native_review"},
    {"slug":"alobam","phrase":"Alobam","pack":"igbo-regional-gems-vol-1","cat":"igbo-expressions","lang":"Igbo / Street Slang (pending native review)","mean":"Friendly term between close friends (pending native verification).","ex":"Pending verified usage example.","vars":["Aloba"],"tags":["igbo","friend"],"ver":"pending_native_review"},
    {"slug":"tule","phrase":"Tule","pack":"igbo-regional-gems-vol-1","cat":"yoruba-street-talk","lang":"Yoruba / Nigerian Slang (pending native review)","mean":"Expression associated with boldness pending native verification.","ex":"Pending verified usage example.","vars":["Tu le"],"tags":["banter","pending-review"],"ver":"pending_native_review"},
    {"slug":"comot","phrase":"Comot","pack":"igbo-regional-gems-vol-1","cat":"pidgin-palace","lang":"Nigerian Pidgin","mean":"'Move away', 'Step aside', or 'Get out of there'.","ex":"Comot road — coming through to #1!","vars":["Komot"],"tags":["move","pidgin"],"ver":"editorial_verified"},
    {"slug":"sapa","phrase":"Sapa","pack":"igbo-regional-gems-vol-1","cat":"hustle-and-lifestyle","lang":"Nigerian Pop Slang","mean":"Humorous slang describing being broke or low on spending money.","ex":"Before payday vs after payday: goodbye Sapa!","vars":["Sapa catch me"],"tags":["wallet","lifestyle"],"ver":"editorial_verified"},
    {"slug":"kundusi","phrase":"Kundusi","pack":"igbo-regional-gems-vol-1","cat":"other-regional","lang":"Nigerian Pop Slang (pending native review)","mean":"Owner-submitted Nigerian slang pending cultural verification.","ex":"Pending verified usage example.","vars":["Kundus"],"tags":["slang","pending-review"],"ver":"pending_native_review"},
    {"slug":"atasa","phrase":"Atasa / Ataasa","pack":"igbo-regional-gems-vol-1","cat":"other-regional","lang":"Nigerian Regional Slang (pending native review)","mean":"Owner-submitted expression pending verified spelling and definition.","ex":"Pending verified usage example.","vars":["Ataasa"],"tags":["regional","pending-review"],"ver":"pending_native_review"},
    {"slug":"wahala","phrase":"Wahala","pack":"genz-wahala-roast-vol-1","cat":"wahala-collection","lang":"Nigerian Pidgin","mean":"Trouble, drama, or chaotic excitement.","ex":"4-player knockout stage just got intense — wahala!","vars":["Wahala be like"],"tags":["trouble","drama"],"ver":"editorial_verified"},
    {"slug":"gbas-gbos","phrase":"Gbas gbos","pack":"genz-wahala-roast-vol-1","cat":"friendly-roast","lang":"Nigerian Pop Slang","mean":"Back-and-forth verbal exchange or rapid trading of hits.","ex":"Back-to-back captures — pure gbas gbos!","vars":["Gbas-gbos"],"tags":["banter","exchange"],"ver":"editorial_verified"},
    {"slug":"vawulence","phrase":"Vawulence","pack":"genz-wahala-roast-vol-1","cat":"friendly-roast","lang":"Nigerian Internet Slang","mean":"Playful chaos, mischievous teasing, or competitive spice.","ex":"Woke up and chose Chase vawulence today.","vars":["Woke up and chose vawulence"],"tags":["banter","tease"],"ver":"editorial_verified"},
    {"slug":"ginger","phrase":"Ginger","pack":"genz-wahala-roast-vol-1","cat":"respect-and-hype","lang":"Nigerian Slang","mean":"Motivation, hype, energy boost, or encouragement.","ex":"Send some ginger to the hot-seat player!","vars":["Ginger me"],"tags":["hype","energy"],"ver":"editorial_verified"},
    {"slug":"no-gree-for-anybody","phrase":"No gree for anybody","pack":"genz-wahala-roast-vol-1","cat":"respect-and-hype","lang":"Nigerian Pidgin / Pop Slang","mean":"Determined resolve not to back down or be intimidated.","ex":"2026 tournament motto: no gree for anybody!","vars":["No gree"],"tags":["determination","genz"],"ver":"editorial_verified"},
    {"slug":"go-warm-eba","phrase":"Go warm eba","pack":"genz-wahala-roast-vol-1","cat":"friendly-roast","lang":"Nigerian Banter Slang","mean":"Humorous dismissal telling a boastful rival to take a seat (pending review).","ex":"Zero points in the Final? Abeg go warm eba!","vars":["Warm eba"],"tags":["roast","banter"],"ver":"pending_native_review"},
    {"slug":"lapo-baby","phrase":"Lapo baby","pack":"genz-wahala-roast-vol-1","cat":"gen-z-naija","lang":"Nigerian 2025/2026 Slang (pending native review)","mean":"Recent Nigerian pop-culture slang pending editorial verification.","ex":"Pending verified usage example.","vars":["Lapo"],"tags":["genz","pending-review"],"ver":"pending_native_review"},
    {"slug":"sope-purrr","phrase":"Sope Purrr","pack":"genz-wahala-roast-vol-1","cat":"gen-z-naija","lang":"Mixed Yoruba/English Slang (pending native review)","mean":"Recent celebratory exclamation pending native review.","ex":"Pending verified usage example.","vars":["Sope Purr"],"tags":["genz","celebration"],"ver":"pending_native_review"},
    {"slug":"chakam","phrase":"Chakam","pack":"genz-wahala-roast-vol-1","cat":"gen-z-naija","lang":"Nigerian Pop Slang (pending native review)","mean":"Playful 'spotted you / caught on camera' slang pending verification.","ex":"Pending verified usage example.","vars":["Chakamm"],"tags":["genz","spotted"],"ver":"pending_native_review"},
    {"slug":"gadus","phrase":"Gadus","pack":"genz-wahala-roast-vol-1","cat":"gen-z-naija","lang":"Nigerian Pop Slang (pending native review)","mean":"Owner-submitted Nigerian slang pending verified meaning.","ex":"Pending verified usage example.","vars":["Gaduss"],"tags":["genz","pending-review"],"ver":"pending_native_review"},
    {"slug":"involve-me","phrase":"Involve me","pack":"genz-wahala-roast-vol-1","cat":"gen-z-naija","lang":"Nigerian Pop Slang","mean":"'Count me in / Don't leave me out of the fun or gift!'","ex":"Tournament opening tonight? Involve me!","vars":["Involve me abeg"],"tags":["join","invite"],"ver":"editorial_verified"},
    {"slug":"everywhere-go-first-blurr","phrase":"Everywhere Go First Blurr","pack":"genz-wahala-roast-vol-1","cat":"wahala-collection","lang":"Nigerian Pop Slang (pending native review)","mean":"Humorous exaggeration for shock after an unexpected turn (pending review).","ex":"Pending verified usage example.","vars":["Everywhere blurr"],"tags":["shock","blur"],"ver":"pending_native_review"},
    {"slug":"aura","phrase":"Aura","pack":"genz-wahala-roast-vol-1","cat":"gen-z-naija","lang":"Global / Nigerian Gen Z Slang","mean":"Charisma, effortless cool, or commanding presence.","ex":"Winning without losing a misdirection — +1000 aura.","vars":["Pure aura"],"tags":["cool","genz"],"ver":"editorial_verified"},
    {"slug":"soft-life","phrase":"Soft life","pack":"football-hustle-love-vol-1","cat":"hustle-and-lifestyle","lang":"Nigerian Lifestyle Slang","mean":"Comfortable, stress-free living earned with ease.","ex":"Victory secured early — soft life unlocked.","vars":["Softlife"],"tags":["lifestyle","chill"],"ver":"editorial_verified"},
    {"slug":"japa","phrase":"Japa","pack":"football-hustle-love-vol-1","cat":"hustle-and-lifestyle","lang":"Yoruba origin / Nigerian Slang","mean":"To flee swiftly, escape trouble, or relocate abroad.","ex":"Saw two chasers predicting me and had to japa cleanly.","vars":["Japa mood"],"tags":["escape","travel"],"ver":"editorial_verified"},
    {"slug":"packaging","phrase":"Packaging","pack":"football-hustle-love-vol-1","cat":"hustle-and-lifestyle","lang":"Nigerian Pop Slang","mean":"Presentation, style, confidence, or clever bluffing.","ex":"All that packaging still couldn't fool Chaser B!","vars":["Pure packaging"],"tags":["style","banter"],"ver":"editorial_verified"},
    {"slug":"hoh-body","phrase":"HOH body","pack":"trc-gold-limited-ed","cat":"premium-limited-editions","lang":"Nigerian Pop Slang (pending native review)","mean":"Pop-culture Head-of-House confidence vibe (pending review).","ex":"Pending verified usage example.","vars":["HOH"],"tags":["hoh","limited"],"ver":"pending_native_review"}
  ]$json$;
  v_gifts jsonb := $json$[
    {"slug":"star","title":"Rising Star","desc":"Bright appreciation star for standout plays.","price":20,"so":1},
    {"slug":"fire","title":"Pure Fire","desc":"Celebrate a scorching winning streak.","price":30,"so":2},
    {"slug":"handshake","title":"Respect Handshake","desc":"True sportsmanship between rivals.","price":40,"so":3},
    {"slug":"football","title":"Super Striker","desc":"Clinical goal-scorer energy in the Arena.","price":50,"so":4},
    {"slug":"suya","title":"Spicy Suya","desc":"Hot yaji appreciation platter.","price":75,"so":5},
    {"slug":"jollof","title":"Party Jollof","desc":"Smoky party jollof — top-tier honour.","price":100,"so":6},
    {"slug":"talking-drum","title":"Talking Drum","desc":"Gangan drum salute for memorable moments.","price":120,"so":7},
    {"slug":"friendship","title":"Friendship Seal","desc":"Celebrate loyal clan friendship.","price":150,"so":8},
    {"slug":"appreciation","title":"Gratitude Emblem","desc":"Heartfelt appreciation from the community.","price":200,"so":9},
    {"slug":"celebration","title":"Celebration Banner","desc":"Cheers for major victories and milestones.","price":250,"so":10},
    {"slug":"trophy","title":"Champion Trophy","desc":"Gold cup for undisputed champions.","price":350,"so":11},
    {"slug":"crown","title":"Obsidian Crown","desc":"Sovereign crown appreciation gift.","price":500,"so":12}
  ]$json$;
  v_cat record;
  v_pk record;
  v_st record;
  v_g record;
  v_cat_id uuid;
  v_pack_id uuid;
begin
  for v_cat in select * from jsonb_to_recordset(v_cats) as c(slug text, name text, "desc" text, so smallint) loop
    insert into public.trc_sticker_categories (slug, name, description, sort_order)
    values (v_cat.slug, v_cat.name, v_cat."desc", v_cat.so)
    on conflict (slug) do nothing;
  end loop;

  for v_pk in select * from jsonb_to_recordset(v_packs) as p(slug text, title text, "desc" text, cat text, price numeric, free boolean, giftable boolean, limited boolean, cover text) loop
    select id into v_cat_id from public.trc_sticker_categories where slug = v_pk.cat;
    insert into public.trc_sticker_packs (
      slug, title, description, category_id, cover_asset_url, price_trc, is_free, is_giftable, is_limited_edition, status, published_at
    ) values (
      v_pk.slug, v_pk.title, v_pk."desc", v_cat_id, v_pk.cover, v_pk.price, v_pk.free, v_pk.giftable, v_pk.limited, 'published', now()
    )
    on conflict (slug) do nothing;
  end loop;

  for v_st in select * from jsonb_to_recordset(v_stickers) as s(slug text, phrase text, pack text, cat text, lang text, mean text, ex text, vars text[], tags text[], ver text) loop
    select id into v_cat_id from public.trc_sticker_categories where slug = v_st.cat;
    select id into v_pack_id from public.trc_sticker_packs where slug = v_st.pack;
    insert into public.trc_stickers (
      slug, phrase, asset_url, meaning, example_usage, language, regional_origin,
      variant_spellings, search_tags, category_id, pack_id, cultural_verification_status, approval_status, published_at
    ) values (
      v_st.slug, v_st.phrase, '/stickers/trc/' || v_st.slug || '.svg', v_st.mean, v_st.ex, v_st.lang,
      case when v_st.ver = 'editorial_verified' then 'Nigeria' else null end,
      coalesce(v_st.vars, '{}'), coalesce(v_st.tags, '{}'), v_cat_id, v_pack_id, v_st.ver, 'approved', now()
    )
    on conflict (slug) do nothing;
  end loop;

  for v_g in select * from jsonb_to_recordset(v_gifts) as g(slug text, title text, "desc" text, price numeric, so smallint) loop
    insert into public.trc_simple_gift_catalog (slug, title, description, asset_url, price_trc, sort_order)
    values (v_g.slug, v_g.title, v_g."desc", '/gifts/trc/' || v_g.slug || '.svg', v_g.price, v_g.so)
    on conflict (slug) do nothing;
  end loop;
end $$;

-- 8. Authoritative Sticker Pack Purchase RPC (Self Purchase -> Permanent Ownership, NO Gifter Tier gain)
create or replace function public.trc_purchase_sticker_pack(
  p_pack_id uuid,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_idem text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_pack public.trc_sticker_packs%rowtype;
  v_existing public.trc_user_sticker_packs%rowtype;
  v_bal numeric(24, 4);
  v_txn jsonb;
  v_txn_id uuid := null;
  v_own_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_pack_id is null or v_idem is null or length(v_idem) < 8 then
    raise exception 'pack_id and valid idempotency_key are required' using errcode = '22023';
  end if;

  select * into v_pack
  from public.trc_sticker_packs
  where id = p_pack_id
    and status = 'published';
  if not found then
    raise exception 'Sticker pack not available for purchase' using errcode = 'P0002';
  end if;

  select * into v_existing
  from public.trc_user_sticker_packs
  where user_id = v_uid and pack_id = p_pack_id
  for update;

  if found and v_existing.revoked_at is null then
    return jsonb_build_object(
      'ownership_id', v_existing.id,
      'pack_id', p_pack_id,
      'already_owned', true,
      'price_trc', v_pack.price_trc
    );
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_ensure_member_classifications(v_uid);

  if not v_pack.is_free and v_pack.price_trc > 0 then
    select coalesce(p.balance, 0) into v_bal
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = 'user:' || v_uid::text || ':trc_coin'
    for update of a;

    if coalesce(v_bal, 0) < v_pack.price_trc then
      raise exception 'Insufficient Ordinary TRC Coin for sticker pack' using errcode = 'P0001';
    end if;

    v_txn := public.trc_coin_post_transaction(jsonb_build_object(
      'reference', 'stk_buy:' || v_uid::text || ':' || v_idem,
      'idempotency_key', 'stk_buy:' || v_uid::text || ':' || v_idem,
      'actor_user_id', v_uid,
      'reason', 'sticker_pack_purchase',
      'metadata', jsonb_build_object('pack_id', p_pack_id, 'pack_slug', v_pack.slug),
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', 'user:' || v_uid::text || ':trc_coin', 'amount', -v_pack.price_trc, 'reason', 'sticker_pack_buy'),
        jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_pack.price_trc, 'reason', 'sticker_pack_revenue')
      )
    ));
    v_txn_id := (v_txn->>'transaction_id')::uuid;
  end if;

  if found then
    update public.trc_user_sticker_packs
      set acquired_via = case when v_pack.is_free or v_pack.price_trc = 0 then 'free_claim' else 'self_purchase' end,
          gifted_by_user_id = null,
          gift_id = null,
          ledger_transaction_id = v_txn_id,
          revoked_at = null,
          created_at = now()
      where id = v_existing.id
      returning id into v_own_id;
  else
    insert into public.trc_user_sticker_packs (
      user_id, pack_id, acquired_via, ledger_transaction_id
    ) values (
      v_uid,
      p_pack_id,
      case when v_pack.is_free or v_pack.price_trc = 0 then 'free_claim' else 'self_purchase' end,
      v_txn_id
    )
    returning id into v_own_id;
  end if;

  return jsonb_build_object(
    'ownership_id', v_own_id,
    'pack_id', p_pack_id,
    'already_owned', false,
    'price_trc', v_pack.price_trc,
    'ledger_transaction_id', v_txn_id
  );
end;
$$;

revoke all on function public.trc_purchase_sticker_pack(uuid, text) from public, anon;
grant execute on function public.trc_purchase_sticker_pack(uuid, text) to authenticated, service_role;

-- 9. Authoritative Gift-a-Sticker-Pack RPC (Updates Gifter Tier ONCE, Zero Withdrawable Cashout)
create or replace function public.trc_gift_sticker_pack(
  p_pack_id uuid,
  p_recipient_user_id uuid,
  p_context_type text default null,
  p_context_id text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_idem text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_pack public.trc_sticker_packs%rowtype;
  v_existing_gift public.trc_gifts%rowtype;
  v_recipient_own public.trc_user_sticker_packs%rowtype;
  v_bal numeric(24, 4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_gift_id uuid;
  v_tier_res jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_pack_id is null or p_recipient_user_id is null or v_idem is null or length(v_idem) < 8 then
    raise exception 'pack_id, recipient_user_id and valid idempotency_key are required' using errcode = '22023';
  end if;
  if p_recipient_user_id = v_uid then
    raise exception 'Cannot gift a sticker pack to yourself' using errcode = '22023';
  end if;

  select * into v_existing_gift
  from public.trc_gifts
  where idempotency_key = 'stk_gift:' || v_idem;
  if found then
    return jsonb_build_object(
      'gift_id', v_existing_gift.id,
      'idempotent', true,
      'reference', v_existing_gift.reference
    );
  end if;

  select * into v_pack
  from public.trc_sticker_packs
  where id = p_pack_id
    and status = 'published';
  if not found or not v_pack.is_giftable or v_pack.price_trc <= 0 then
    raise exception 'This sticker pack is not available as a paid gift' using errcode = 'P0002';
  end if;

  select * into v_recipient_own
  from public.trc_user_sticker_packs
  where user_id = p_recipient_user_id and pack_id = p_pack_id
  for update;

  if found and v_recipient_own.revoked_at is null then
    raise exception 'Recipient already permanently owns this sticker pack' using errcode = 'P0001';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_ensure_member_classifications(v_uid);
  perform public.trc_coin_ensure_member_classifications(p_recipient_user_id);

  select coalesce(p.balance, 0) into v_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin'
  for update of a;

  if coalesce(v_bal, 0) < v_pack.price_trc then
    raise exception 'Insufficient Ordinary TRC Coin to gift this sticker pack' using errcode = 'P0001';
  end if;

  v_ref := 'stk_gift:' || v_uid::text || ':' || v_idem;
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_ref,
    'actor_user_id', v_uid,
    'counterparty_user_id', p_recipient_user_id,
    'reason', 'sticker_pack_gift',
    'metadata', jsonb_build_object('pack_id', p_pack_id, 'pack_slug', v_pack.slug, 'context_type', p_context_type, 'context_id', p_context_id),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'user:' || v_uid::text || ':trc_coin', 'amount', -v_pack.price_trc, 'reason', 'sticker_pack_gift_debit'),
      jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_pack.price_trc, 'reason', 'sticker_pack_gift_revenue')
    )
  ));
  v_txn_id := (v_txn->>'transaction_id')::uuid;

  insert into public.trc_gifts (
    reference, idempotency_key, sender_user_id, beneficiary_profile_id,
    gross_amount, platform_fee_amount, host_amount, beneficiary_amount,
    platform_bps, host_bps, beneficiary_bps, public_anonymous,
    ledger_transaction_id, gift_kind, sticker_pack_id, context_type, context_id, status
  ) values (
    v_ref, 'stk_gift:' || v_idem, v_uid, p_recipient_user_id,
    v_pack.price_trc, v_pack.price_trc, 0, 0,
    10000, 0, 0, false,
    v_txn_id, 'sticker_pack_gift', p_pack_id, p_context_type, p_context_id, 'delivered'
  )
  returning id into v_gift_id;

  if v_recipient_own.id is not null then
    update public.trc_user_sticker_packs
      set acquired_via = 'gift_received',
          gifted_by_user_id = v_uid,
          gift_id = v_gift_id,
          ledger_transaction_id = v_txn_id,
          revoked_at = null,
          created_at = now()
      where id = v_recipient_own.id;
  else
    insert into public.trc_user_sticker_packs (
      user_id, pack_id, acquired_via, gifted_by_user_id, gift_id, ledger_transaction_id
    ) values (
      p_recipient_user_id, p_pack_id, 'gift_received', v_uid, v_gift_id, v_txn_id
    );
  end if;

  insert into public.trc_gifter_spend_events (user_id, gift_id, event_kind, amount_trc)
  values (v_uid, v_gift_id, 'gift_completed', v_pack.price_trc)
  on conflict (gift_id, event_kind) do nothing;

  v_tier_res := public.trc_recompute_gifter_tier(v_uid);

  perform public.trc_notify(
    p_recipient_user_id,
    v_uid,
    'sticker_pack_gift',
    'You Received a Sticker Pack!',
    'A member gifted you permanent access to "' || v_pack.title || '".',
    'trc_sticker_packs',
    p_pack_id,
    jsonb_build_object('pack_id', p_pack_id, 'pack_slug', v_pack.slug, 'gift_id', v_gift_id),
    'stk_gift:' || v_gift_id::text
  );

  perform public.trc_record_public_activity(
    v_uid,
    'public_gift',
    'Gifted sticker pack "' || v_pack.title || '"',
    'Sent a permanent Nigerian slang sticker pack across TRC games and chats.',
    p_context_type,
    jsonb_build_object('gift_id', v_gift_id, 'pack_slug', v_pack.slug, 'recipient_user_id', p_recipient_user_id),
    'gift:' || v_gift_id::text,
    'public'
  );

  return jsonb_build_object(
    'gift_id', v_gift_id,
    'idempotent', false,
    'reference', v_ref,
    'pack_id', p_pack_id,
    'gifter_tier', (v_tier_res->>'gifter_tier')::smallint
  );
end;
$$;

revoke all on function public.trc_gift_sticker_pack(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.trc_gift_sticker_pack(uuid, uuid, text, text, text) to authenticated, service_role;

-- 10. Authoritative Simple Player Gift RPC (Static Appreciation Card, Zero Withdrawable Cashout)
create or replace function public.trc_send_simple_gift(
  p_gift_item_id uuid,
  p_recipient_user_id uuid,
  p_context_type text default null,
  p_context_id text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_idem text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_item public.trc_simple_gift_catalog%rowtype;
  v_existing public.trc_gifts%rowtype;
  v_bal numeric(24, 4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_gift_id uuid;
  v_tier_res jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_gift_item_id is null or p_recipient_user_id is null or v_idem is null or length(v_idem) < 8 then
    raise exception 'gift_item_id, recipient_user_id and valid idempotency_key are required' using errcode = '22023';
  end if;
  if p_recipient_user_id = v_uid then
    raise exception 'Cannot send a gift to yourself' using errcode = '22023';
  end if;

  select * into v_existing
  from public.trc_gifts
  where idempotency_key = 'simple_gift:' || v_idem;
  if found then
    return jsonb_build_object(
      'gift_id', v_existing.id,
      'idempotent', true,
      'reference', v_existing.reference
    );
  end if;

  select * into v_item
  from public.trc_simple_gift_catalog
  where id = p_gift_item_id and is_active = true;
  if not found then
    raise exception 'Gift item not available' using errcode = 'P0002';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_ensure_member_classifications(v_uid);
  perform public.trc_coin_ensure_member_classifications(p_recipient_user_id);

  select coalesce(p.balance, 0) into v_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin'
  for update of a;

  if coalesce(v_bal, 0) < v_item.price_trc then
    raise exception 'Insufficient Ordinary TRC Coin to send gift' using errcode = 'P0001';
  end if;

  v_ref := 'simple_gift:' || v_uid::text || ':' || v_idem;
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_ref,
    'actor_user_id', v_uid,
    'counterparty_user_id', p_recipient_user_id,
    'reason', 'simple_player_gift',
    'metadata', jsonb_build_object('gift_item_id', p_gift_item_id, 'slug', v_item.slug, 'context_type', p_context_type, 'context_id', p_context_id),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'user:' || v_uid::text || ':trc_coin', 'amount', -v_item.price_trc, 'reason', 'simple_gift_debit'),
      jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_item.price_trc, 'reason', 'simple_gift_revenue')
    )
  ));
  v_txn_id := (v_txn->>'transaction_id')::uuid;

  insert into public.trc_gifts (
    reference, idempotency_key, sender_user_id, beneficiary_profile_id,
    gross_amount, platform_fee_amount, host_amount, beneficiary_amount,
    platform_bps, host_bps, beneficiary_bps, public_anonymous,
    ledger_transaction_id, gift_kind, simple_gift_item_id, context_type, context_id, status
  ) values (
    v_ref, 'simple_gift:' || v_idem, v_uid, p_recipient_user_id,
    v_item.price_trc, v_item.price_trc, 0, 0,
    10000, 0, 0, false,
    v_txn_id, 'simple_appreciation', p_gift_item_id, p_context_type, p_context_id, 'delivered'
  )
  returning id into v_gift_id;

  insert into public.trc_gifter_spend_events (user_id, gift_id, event_kind, amount_trc)
  values (v_uid, v_gift_id, 'gift_completed', v_item.price_trc)
  on conflict (gift_id, event_kind) do nothing;

  v_tier_res := public.trc_recompute_gifter_tier(v_uid);

  perform public.trc_notify(
    p_recipient_user_id,
    v_uid,
    'gift_received',
    'You Received "' || v_item.title || '"',
    'A community member sent you a ' || v_item.title || ' appreciation gift.',
    'trc_gifts',
    v_gift_id,
    jsonb_build_object('gift_id', v_gift_id, 'item_slug', v_item.slug, 'context_type', p_context_type),
    'simple_gift:' || v_gift_id::text
  );

  perform public.trc_record_public_activity(
    v_uid,
    'public_gift',
    'Sent "' || v_item.title || '" appreciation gift',
    null,
    p_context_type,
    jsonb_build_object('gift_id', v_gift_id, 'item_slug', v_item.slug, 'recipient_user_id', p_recipient_user_id),
    'gift:' || v_gift_id::text,
    'public'
  );

  return jsonb_build_object(
    'gift_id', v_gift_id,
    'idempotent', false,
    'reference', v_ref,
    'item_slug', v_item.slug,
    'gifter_tier', (v_tier_res->>'gifter_tier')::smallint
  );
end;
$$;

revoke all on function public.trc_send_simple_gift(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.trc_send_simple_gift(uuid, uuid, text, text, text) to authenticated, service_role;

-- 11. Authoritative Refund & Gifter Tier Reversal (Owner / Finance Worker Only)
create or replace function public.trc_refund_gift(
  p_gift_id uuid,
  p_reason text default 'admin_refund',
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gift public.trc_gifts%rowtype;
  v_idem text := coalesce(nullif(btrim(coalesce(p_idempotency_key, '')), ''), 'refund:' || p_gift_id::text);
  v_txn jsonb;
  v_txn_id uuid;
  v_tier_res jsonb;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'Platform owner or service_role required to refund gifts' using errcode = '42501';
  end if;

  select * into v_gift
  from public.trc_gifts
  where id = p_gift_id
  for update;

  if not found then
    raise exception 'Gift record not found' using errcode = 'P0002';
  end if;

  if v_gift.status <> 'delivered' then
    return jsonb_build_object(
      'gift_id', v_gift.id,
      'already_refunded', true,
      'status', v_gift.status
    );
  end if;

  if v_gift.gift_kind not in ('simple_appreciation', 'sticker_pack_gift') then
    raise exception 'Only simple appreciation or sticker pack gifts can be refunded through this workflow' using errcode = '22023';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_ensure_member_classifications(v_gift.sender_user_id);

  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', 'gift_refund:' || v_gift.id::text || ':' || v_idem,
    'idempotency_key', 'gift_refund:' || v_gift.id::text || ':' || v_idem,
    'actor_user_id', (select auth.uid()),
    'counterparty_user_id', v_gift.sender_user_id,
    'reason', 'gift_refund_reversal',
    'metadata', jsonb_build_object('gift_id', v_gift.id, 'refund_reason', coalesce(p_reason, 'admin_refund')),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', -v_gift.gross_amount, 'reason', 'gift_refund_fee_debit'),
      jsonb_build_object('account_code', 'user:' || v_gift.sender_user_id::text || ':trc_coin', 'amount', v_gift.gross_amount, 'reason', 'gift_refund_sender_credit')
    )
  ));
  v_txn_id := (v_txn->>'transaction_id')::uuid;

  update public.trc_gifts
    set status = 'refunded',
        refunded_at = now(),
        refund_ledger_transaction_id = v_txn_id,
        refund_reason = left(btrim(coalesce(p_reason, 'admin_refund')), 300)
    where id = v_gift.id;

  if v_gift.gift_kind = 'sticker_pack_gift' then
    update public.trc_user_sticker_packs
      set revoked_at = now()
      where gift_id = v_gift.id
        and revoked_at is null;
  end if;

  -- Positive amount_trc paired with 'gift_reversed' subtracts from sender eligible spend
  insert into public.trc_gifter_spend_events (user_id, gift_id, event_kind, amount_trc)
  values (v_gift.sender_user_id, v_gift.id, 'gift_reversed', v_gift.gross_amount)
  on conflict (gift_id, event_kind) do nothing;

  v_tier_res := public.trc_recompute_gifter_tier(v_gift.sender_user_id);

  return jsonb_build_object(
    'gift_id', v_gift.id,
    'already_refunded', false,
    'status', 'refunded',
    'refund_transaction_id', v_txn_id,
    'gifter_tier', (v_tier_res->>'gifter_tier')::smallint
  );
end;
$$;

revoke all on function public.trc_refund_gift(uuid, text, text) from public, anon;
grant execute on function public.trc_refund_gift(uuid, text, text) to authenticated, service_role;
