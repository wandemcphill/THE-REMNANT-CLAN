# Privacy and Direct Messages Review — 2026-12-09

Scope: PRD.md v2.0 sections 3 (minimal personal information), 5 (roles and permissions), and 6.9 (messaging). Live database checks were read-only, except where noted.

## Fixed in this cycle

### D1 — Private DMs were broader than the PRD (fixed)

- PRD sections 5 and 6.9: community members and subscribers have no DMs. Private 1-on-1 DMs are limited to Mumcy Imisi with chief moderators, moderators, gifters, partners and affiliate owners.
- Before: `private.can_dm_pair` also allowed affiliate owners with chief moderators and moderators (Tier 2), and affiliate community members with affiliate owners and moderators (Tier 3).
- Fix: migration `20261246_trc_dm_pairs_match_prd.sql` (PR #66). Independent security review: APPROVE. Applied to the live database and recorded in `schema_migrations`.
- Impact: the live database had 2 `dm_threads` rows, and both match the new rule. Product note: affiliate owners no longer DM community members or staff outside the PRD list.

### Verified controls

- `dm_threads` and `dm_messages` have row-level security enabled. The `SELECT` policies limit reads to the thread's founder and counterpart. The `INSERT` policies call `private.can_dm_pair`.
- The `dm_messages` UPDATE policy limits mark-as-read to the recipient.
- `private.can_dm_pair` is `SECURITY DEFINER`, with `search_path` set to empty. `anon` has no `EXECUTE` on it.

## Open findings

### P1 — Anonymous users can read every column of `profiles` (in progress)

**Status (2026-12-09):**
- Public field list chosen: "minimal" (`src/lib/public-profile.ts`). Public: id, username, display_name, avatar_url, cover_url, role, verification and subscriber flags, TikTok handle and bio, city, country, business fields, social links, badges, created_at, updated_at, gifter fields (`top_gifter_rank`, `gifter_level`, `gifter_coins_manual`), Destiny Helper fields. Hidden: birthday, loyalty, tickets, streak, check-in, referral fields, TikTok follower/like/following stats and sync time, seal serial, `residence_state`, `state_of_origin`.
- PR [#71](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/71) merged (code for logged-out queries, `/verify` via RPC, and migration files). Independent security review: APPROVE on 1e4493e (three Low follow-ups), then APPROVE on 3d57c48 with no findings.
- Migration `20261248_trc_verify_clan_seal_rpc.sql` applied live and recorded in `schema_migrations` (77 rows).
- Migration `20261249_profiles_anon_public_columns.sql` **not yet applied**. It must run only after the merged code (c39ba6d or later) is serving production. The repo has no recorded production deploy target, so this has not been verified. Once confirmed, apply the migration, then check with `has_column_privilege('anon', 'public.profiles', 'birth_day', 'SELECT')` (expect false) and HTTP-smoke the logged-out pages.
- Known logged-out impacts: origin lines are hidden on directory and profile pages; the birthday list and recruiter board are for signed-in users only; the Gifters hub shows no TikTok follower or like counts for logged-out visitors.

- Live policy `profiles_select`: `roles = {anon, authenticated}`, `qual = true`. Anonymous clients can read every row and every column.
- Columns include `birth_day`, `birth_month`, `city`, `country`, `loyalty_points`, `raffle_tickets`, `referred_by`, `daily_streak`, `gifter_coins_manual`, `tiktok_followers`, `tiktok_likes`, `business_*`, `state_of_origin`, `residence_state`, `seal_serial_code` and `badges`.
- PRD impact: section 3 says "minimal personal information". Section 5 says subscribers appear only as picture and `@username`, with no individual profile page. The subscribers page is compliant in its UI (`src/app/subscribers/page.tsx` selects `id, username, tiktok_handle, avatar_url`), but a direct PostgREST call returns the full row for subscribers.
- Also: the `profiles` table grants included `INSERT`, `UPDATE`, `DELETE`, `REFERENCES` and `TRIGGER` to `anon`. **Done:** migration `20261247_profiles_anon_no_write_grants.sql` (PR #68, independent review APPROVE, applied to live DB) removed them. `anon` keeps `SELECT` only. The read exposure below is still open.
- Why not fixed in this cycle: 86 source files reference `profiles`. Some anonymous paths use `select *` or embed `profiles(*)`, for example `src/app/profile/[username]/page.tsx:98,109`. A column-level revoke would make those queries fail for logged-out visitors.
- Plan (needs a PR and a review, then a logged-out browser check of `/`, `/directory`, `/subscribers`, `/profile/[username]`, `/sponsors/[slug]`, `/affiliates/[slug]`, `/gifters`):
  1. Inventory every anonymous query that touches `profiles`, with its selected columns.
  2. Move each anonymous read to an explicit public-column list, or to a `public_profiles` view that exposes only the public columns.
  3. Revoke `SELECT` on `profiles` from `anon`, grant `SELECT` on the public-column list, and revoke `INSERT`, `UPDATE`, `DELETE`, `TRIGGER` and `REFERENCES` from `anon`.
  4. Keep `authenticated` reads unchanged in this step. Tighten them in a later step, after a product decision on what members may see of each other.

## Owner decisions still needed

- Confirm the PRD's "no DMs" rule for community members is the intended behaviour. This review followed the PRD.
- Confirm which profile fields are public. P1 cannot be scoped correctly without that list.
- Rotate the Supabase database password (exposed in chat on 2026-12-09).
