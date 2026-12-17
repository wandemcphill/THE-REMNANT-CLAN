-- TRC Tier-4 "Apex" gifts for the Gift Stage overlay (remnant-clan-live studio).
--
-- Adds five high-tier simple appreciation gifts to the existing catalogue. Animations ship in the
-- app (public/gift-stage); this migration only adds purchasable catalogue rows.
-- Prices are the studio defaults and are OWNER-ADJUSTABLE before apply:
--   update public.trc_simple_gift_catalog set price_trc = <n> where slug = '<slug>';
--
-- DRAFT: committed for review. Not applied to the live Supabase project by the engineering session.
-- Idempotent: safe to re-run; never overwrites an owner-edited price or title.
-- Does not touch wallet, coin, gift accounting or gifter-tier RPCs.

insert into public.trc_simple_gift_catalog (slug, title, description, asset_url, price_trc, sort_order, is_active)
values
  ('panda', 'Bamboo Royal', 'Studio giant panda in a royal gold collar with emerald jade bamboo. Apex gift.', '/gift-stage/gifts/tier4/panda-animal.webp', 5000, 13, true),
  ('dolphin', 'Celestial Dolphin', 'Silver-blue dolphin breaching through luminous crystal water ribbons. Apex gift.', '/gift-stage/gifts/tier4/dolphin-animal.webp', 7500, 14, true),
  ('komodo-dragon', 'Komodo Sovereign', 'Armoured emerald-obsidian Komodo dragon with a golden crest. Apex gift.', '/gift-stage/gifts/tier4/komodo-dragon-animal.webp', 10000, 15, true),
  ('polar-bear', 'Frost Monarch', 'Roaring arctic polar bear shattering crystal ice with a silver salmon. Apex gift.', '/gift-stage/gifts/tier4/polar-bear-animal.webp', 12500, 16, true),
  ('black-jaguar', 'Obsidian Jaguar', 'Melanistic black jaguar mid-pounce with gilded emerald rim light. Apex gift.', '/gift-stage/gifts/tier4/black-jaguar-animal.webp', 15000, 17, true)
on conflict (slug) do nothing;
