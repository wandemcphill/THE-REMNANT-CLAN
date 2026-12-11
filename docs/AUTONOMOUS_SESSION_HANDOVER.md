# TRC — Autonomous Session Handover

**Branch:** `main`  
**Commit inspected:** `bbdc21872f2a608cf8a193285f087ede88c7084f`  
**Date:** 2026-12-11  
**Supabase project:** `jjpuqygbteoqeutgvuab`

This file replaces the 2026-12-10 handover that still described PR #239 as the active branch. Older root ledgers (`TRC_GROK_CURSOR_START_HERE.md`, `TRC_TASK_LEDGER.md`, `TRC_FEATURE_CAPABILITY_REGISTER.md`, `TRC_IMPLEMENTATION_ROADMAP.md`) describe that earlier branch. They are not proof that a feature currently works. Use `docs/WHOLE_APPLICATION_INTEGRATION_MAP.md`.

## Verified on this session

- `origin/main` is `bbdc218` (PR #254 merged on top of PR #255).
- Live `supabase_migrations.schema_migrations` contains `20261270` through `20261278`.
- Live Arena queue tables exist and, at inspection, contained no tickets, assignments, or matches.
- A disposable Postgres 16 replay of the baseline plus all 108 migration files succeeded, including `20261279`.
- `scripts/db/arena-queue-claim.test.mjs` passed on that replay: a live assignment blocks a second claim, completing or cancelling the match releases it, and the same members can be claimed into a later match. A missing match row older than 30 seconds is released. A fresh in-flight claim is kept.
- The same lifecycle was executed against the live schema inside a transaction and rolled back before the real apply. After rollback, no test matches remained.
- Migration `20261279` is now applied on the live project and recorded in `supabase_migrations.schema_migrations`. `trc_arena_active_queue_match(uuid)` exists, trigger `trc_arena_matches_release_queue` exists, and the assignment table was still empty after the apply.

## Still open

1. A match that stays `live` forever still holds its queue assignment until cancelled. Staff or a participant can call `POST /api/arena/matches/[matchId]/cancel` (`ArenaServerService.cancelMatch`); there is still no automatic age-based sweeper.
2. Only Naija Quiz Arena is in the member queue. The lobby says so, and that copy was checked in the local browser, including a 390px width with no horizontal overflow. The other five modes have engines and staff rehearsal tools. They are not operational member-versus-member queues, and they have not been played with two independent accounts. Pressing Quiz Arena 1v1 on the local dev server returned the Arena storage error because `TRC_ARENA_DB_ENABLED` is not set there.
3. `TRC_ARENA_DB_ENABLED` and `TRC_ARENA_RNG_SALT` are deployment settings. Queue match creation returns 503 until both are set. This session did not confirm the production host has them.
4. Whole-product journeys (wallet, raffle, trading, Box Games, notifications, media) were not re-played end to end in this session. The integration map lists them as code-located, not journey-verified.
5. Rotate the Supabase database password. It has been pasted into chat more than once.

## Next implementation

Continue from the defect register in `docs/WHOLE_APPLICATION_INTEGRATION_MAP.md`. Queue assignment release (#256) plus the stuck-`live` cancel/abandon API are in place. Next: optional sweeper for aged `live` rows, then a real two-account Quiz Arena match once the Arena salt and database flag are present in the running app.
