# Phase 1 — Profile, follow and content identity foundation

## 1. What was inspected
- Registration in `src/app/auth/page.tsx` (no prior auto-follow)
- Profiles / `mumcy_imisi` role as official platform identity
- Affiliate membership (`affiliate_community_members`) and absence of a TRC follow graph
- PR #9 merged on `main` at `af22f6a`; payments remain paused

## 2. What was implemented
- Official display name enforcement: **MUMCY IMISI**
- `trc_page_follows` free follow/subscribe graph
- Mandatory immutable platform subscription on profile insert + registration RPC
- Follow/unfollow RPCs with impersonation prevention
- Affiliate follow syncs community membership
- `/api/follows` + `FollowButton` on profiles
- Unit tests for follow identity rules

## 3. Files changed
- `supabase/migrations/20261209_trc_phase1_follows_identity.sql`
- `src/lib/follows/*`, `src/components/follows/FollowButton.tsx`
- `src/app/api/follows/route.ts`
- `src/app/auth/page.tsx`, `src/app/profile/[username]/page.tsx`
- `src/lib/clan-config.ts`, `src/types/database.ts`

## 4. Database migrations added
- `20261209_trc_phase1_follows_identity.sql`

## 5. New or updated RPCs/functions
- `trc_official_platform_profile_id`
- `trc_ensure_official_platform_follow`
- `trc_follow_page` / `trc_unfollow_page`
- `trc_page_follower_count`
- Triggers: platform display guard, auto-follow, immutable platform follow guard

## 6. Authorization and RLS changes
- `trc_page_follows` SELECT open; no authenticated direct write policies (RPC-only writes)
- Platform unfollow rejected at trigger + API

## 7. Tests written and executed
- `src/lib/follows/rules.test.ts` (vitest)

## 8. Actual test outcomes
- See CI/`npm test` after Phase stack lands

## 9. Known blockers
- Live DB apply of Phase 1 migration still required on `jjpuqygbteoqeutgvuab`
- Profile insert trigger depends on existing (remote) profile-creation trigger

## 10. Remaining work
- Phases 2–8 per master plan
