-- =============================================================================
-- 20261303: Sticker Catalog Expansion, Fair Pack Value & Native Review Hygiene
--   1. Fix TRC Gold Crown Collector Pack (400 TRC): dedicated cover + 5 verified
--      collector stickers alongside preserved pending-review HOH body.
--   2. Expand Hustle, Banter & Friendship (250 TRC) from 3 -> 8 verified stickers.
--   3. Populate empty Hausa Expressions category (#5) inside Indigenous Gems.
--   4. Gate all `pending_native_review` stickers to `approval_status = 'in_review'`
--      and move unverified indigenous packs (`yoruba-street-talk-vol-1`,
--      `igbo-regional-gems-vol-1`) to `status = 'in_review'` until native speakers
--      verify and publish them via /admin/stickers.
-- =============================================================================

-- 1. Update pack metadata & status gating
update public.trc_sticker_packs
set description = 'Football banter, hustle motivation, clan friendship, Soft Life, Japa, and Packaging.',
    updated_at = now()
where slug = 'football-hustle-love-vol-1';

update public.trc_sticker_packs
set description = 'Limited Obsidian Gold collector edition celebrating TRC champions, clutch streaks, and hot-seat royalty.',
    cover_asset_url = '/stickers/trc/trc-crown-mvp.svg',
    updated_at = now()
where slug = 'trc-gold-limited-ed';

update public.trc_sticker_packs
set status = 'in_review',
    updated_at = now()
where slug in ('yoruba-street-talk-vol-1', 'igbo-regional-gems-vol-1')
  and status = 'published';

-- 2. Gate any unverified pending_native_review stickers out of live sale until native review completes
update public.trc_stickers
set approval_status = 'in_review',
    updated_at = now()
where cultural_verification_status = 'pending_native_review'
  and approval_status = 'approved';

-- 3. Upsert 14 new stickers (5 Football/Hustle/Friendship + 5 TRC Gold Collector + 4 Hausa)
with s(slug, phrase, pack_slug, cat_slug, lang, meaning, example_usage, variants, tags, verif, approval) as (
  values
    -- Hustle, Banter & Friendship Vol. 1 (+5 -> 8 verified)
    ('top-bins', 'Top Bins!', 'football-hustle-love-vol-1', 'football-banter', 'Nigerian Football Banter',
      'An unstoppable top-corner finish or pinpoint winning play.',
      'Top-right zone past the keeper — absolute top bins!',
      array['Top corner','Banger'], array['football','goal','penalty','banter'], 'editorial_verified', 'approved'),
    ('clean-sheet', 'Clean Sheet!', 'football-hustle-love-vol-1', 'football-banter', 'Nigerian Football Banter',
      'Flawless defence without conceding a single goal or capture.',
      'Zero captures all stage — clean sheet mentality!',
      array['No goals conceded'], array['football','defense','keeper','banter'], 'editorial_verified', 'approved'),
    ('offside-banter', 'Offside!', 'football-hustle-love-vol-1', 'football-banter', 'Nigerian Football Banter',
      'Calling out a wild guess, premature brag, or bold bluff.',
      'Celebrating before the final reveal? That''s offside!',
      array['VAR check'], array['football','banter','tease','var'], 'editorial_verified', 'approved'),
    ('hustle-pays', 'Hustle Pays', 'football-hustle-love-vol-1', 'hustle-and-lifestyle', 'Nigerian English',
      'Steady discipline and grind turning into real results.',
      'Climbed from Level 1 to Level 30 — hustle pays!',
      array['Grind','Work hard'], array['hustle','motivation','success'], 'editorial_verified', 'approved'),
    ('clan-family', 'Clan Family', 'football-hustle-love-vol-1', 'love-and-friendship', 'English / TRC Community',
      'Warm salute celebrating loyal TRC community bonds.',
      'Win or lose, we back each other — Clan Family!',
      array['Remnant family','Crew'], array['friendship','love','community','clan'], 'editorial_verified', 'approved'),

    -- TRC Gold Crown Collector Pack (+5 verified -> 6 total)
    ('trc-crown-mvp', 'Obsidian Crown', 'trc-gold-limited-ed', 'premium-limited-editions', 'English / TRC Collector',
      'Collector Obsidian Gold emblem saluting the match MVP.',
      'Clean sweep in the Final — Obsidian Crown earned!',
      array['Crown MVP'], array['gold','crown','limited','mvp'], 'editorial_verified', 'approved'),
    ('trc-grand-champion', 'Grand Champion', 'trc-gold-limited-ed', 'premium-limited-editions', 'English / TRC Collector',
      'Prestigious collector badge for tournament and stage winners.',
      'Undisputed Grand Champion of tonight''s Arena!',
      array['Champ'], array['champion','trophy','limited','gold'], 'editorial_verified', 'approved'),
    ('trc-hot-seat-king', 'Hot-Seat Royalty', 'trc-gold-limited-ed', 'premium-limited-editions', 'English / TRC Collector',
      'Celebrating calm dominance and clever misdirections from the hot seat.',
      'Seven straight questions without a capture — Hot-Seat Royalty!',
      array['Hot Seat'], array['chase','hot-seat','limited','gold'], 'editorial_verified', 'approved'),
    ('trc-clutch-legend', 'Clutch Legend', 'trc-gold-limited-ed', 'premium-limited-editions', 'English / TRC Collector',
      'For last-second tie-breakers, sudden-death wins, and decisive reads.',
      'Won sudden death by one point — pure Clutch Legend!',
      array['Clutch'], array['clutch','sudden-death','limited','gold'], 'editorial_verified', 'approved'),
    ('trc-unbeaten-streak', 'Unbeaten Streak', 'trc-gold-limited-ed', 'premium-limited-editions', 'English / TRC Collector',
      'Honouring a blazing competitive win streak across ranked matches.',
      'Five ranked wins back-to-back — Unbeaten Streak!',
      array['Win Streak'], array['streak','unbeaten','limited','gold'], 'editorial_verified', 'approved'),

    -- Hausa Expressions (Category #5 — queued for native speaker review before publishing)
    ('sannu-da-zuwa', 'Sannu da zuwa', 'igbo-regional-gems-vol-1', 'hausa-expressions', 'Hausa (pending native review)',
      'Warm Hausa welcome greeting (''Welcome''); regional orthography and usage example pending native-speaker verification.',
      'Pending verified usage example.',
      array['Sanu da zuwa'], array['hausa','welcome','greeting','pending-review'], 'pending_native_review', 'in_review'),
    ('nagode', 'Nagode', 'igbo-regional-gems-vol-1', 'hausa-expressions', 'Hausa (pending native review)',
      'Hausa expression of gratitude (''Thank you''); tone and usage example pending native-speaker verification.',
      'Pending verified usage example.',
      array['Na gode'], array['hausa','thanks','gratitude','pending-review'], 'pending_native_review', 'in_review'),
    ('lafiya-lau', 'Lafiya lau', 'igbo-regional-gems-vol-1', 'hausa-expressions', 'Hausa (pending native review)',
      'Hausa expression meaning ''All is well / Very well''; usage example pending native-speaker verification.',
      'Pending verified usage example.',
      array['Lafiya qalau'], array['hausa','peace','well','pending-review'], 'pending_native_review', 'in_review'),
    ('madalla', 'Madalla!', 'igbo-regional-gems-vol-1', 'hausa-expressions', 'Hausa (pending native review)',
      'Hausa exclamation of approval (''Great! / Well done!''); usage example pending native-speaker verification.',
      'Pending verified usage example.',
      array['Masha Allah'], array['hausa','hype','approval','pending-review'], 'pending_native_review', 'in_review')
)
insert into public.trc_stickers (
  slug, phrase, asset_url, meaning, example_usage, language, regional_origin,
  variant_spellings, search_tags, category_id, pack_id, moderation_class,
  cultural_verification_status, source_notes, licence_info, approval_status, version, published_at
)
select
  s.slug,
  s.phrase,
  '/stickers/trc/' || s.slug || '.svg',
  s.meaning,
  s.example_usage,
  s.lang,
  case when s.verif = 'editorial_verified' then 'Nigeria' else null end,
  s.variants,
  s.tags,
  c.id,
  p.id,
  'all_ages',
  s.verif,
  'TRC Nigerian Expression Catalogue (original vector SVG artwork; native-speaker review tracked).',
  'Original TRC Illustration (Proprietary TRC Rights)',
  s.approval,
  2,
  case when s.approval = 'approved' then now() else null end
from s
join public.trc_sticker_categories c on c.slug = s.cat_slug
join public.trc_sticker_packs p on p.slug = s.pack_slug
on conflict (slug) do update set
  phrase = excluded.phrase,
  asset_url = excluded.asset_url,
  meaning = excluded.meaning,
  example_usage = excluded.example_usage,
  category_id = excluded.category_id,
  pack_id = excluded.pack_id,
  cultural_verification_status = excluded.cultural_verification_status,
  approval_status = excluded.approval_status,
  version = excluded.version,
  updated_at = now();
