-- Pidgin sticker packs: art licences confirmed by the owner (2026-12-17), so the 10 imported packs go live.
-- Only packs created by 20261333 (slug prefix 'pidgin-' with in_review status) are touched.
update public.trc_stickers s
   set approval_status = 'approved'
  from public.trc_sticker_packs p
 where s.pack_id = p.id
   and p.status = 'in_review'
   and p.slug in (
     'pidgin-celebration-owambe', 'pidgin-clan-reactions', 'pidgin-football-gaming', 'pidgin-hausa-arewa',
     'pidgin-igbo-banter', 'pidgin-naija-pidgin', 'pidgin-nollywood-reactions', 'pidgin-pidgin-memes',
     'pidgin-sapa-urgent2k', 'pidgin-yoruba-vibes'
   )
   and s.approval_status = 'in_review';

update public.trc_sticker_packs
   set status = 'published', published_at = coalesce(published_at, now()), updated_at = now()
 where status = 'in_review'
   and slug in (
     'pidgin-celebration-owambe', 'pidgin-clan-reactions', 'pidgin-football-gaming', 'pidgin-hausa-arewa',
     'pidgin-igbo-banter', 'pidgin-naija-pidgin', 'pidgin-nollywood-reactions', 'pidgin-pidgin-memes',
     'pidgin-sapa-urgent2k', 'pidgin-yoruba-vibes'
   );