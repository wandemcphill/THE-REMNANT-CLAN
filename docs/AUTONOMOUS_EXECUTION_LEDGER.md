# TRC — Autonomous Execution Master Completion Ledger

**Repository:** `wandemcphill/THE-REMNANT-CLAN`  
**Primary Branch:** `main` (`bbdc21872f2a608cf8a193285f087ede88c7084f`, through PR #254)  
**Target Supabase Project Ref:** `jjpuqygbteoqeutgvuab`  
**Last Updated:** 2026-12-11

The phase table below is a historical log. It is not the current completion record. Rows marked VERIFIED or COMPLETE were written against earlier Arena work and do not mean the whole product is finished. Current evidence is `docs/WHOLE_APPLICATION_INTEGRATION_MAP.md`.

## Correction (2026-12-11, queue assignment lifecycle)

- `main` is `bbdc218`, not PR #239.
- Live `schema_migrations` contains `20261270` through `20261279`. Arena match, ticket, and assignment tables exist. At inspection, before and after `20261279`, they held no rows.
- `trc_arena_queue_assignments.user_id` is the primary key. Before migration `20261279`, a claim row was removed only when match creation failed. A completed or cancelled match left the row in place, and the queue API treated that row as a permanent active match.
- `20261279` releases assignments when a match becomes `completed` or `cancelled`, and `trc_arena_active_queue_match` releases a missing match row after 30 seconds. A `scheduled` or `live` match, and a claim still inside that 30-second window, keeps the assignment.
- Stuck-`live` abandon/cancel (D-QUEUE-02): `ArenaServerService.cancelMatch` and `POST /api/arena/matches/[matchId]/cancel` move non-terminal matches to `cancelled` (idempotent), void unsettled prize funding, and rely on the release trigger. No automatic age-based sweeper yet.
- Member matchmaking creates Naija Quiz Arena only. Penalty Clash, Dice Race, Drop Zone, Roll & Drop, and Quiz Game Show are not member-queue modes.
- The public subscribers list no longer substitutes the TRC username when a TikTok handle is missing.

## Correction (2026-12-11, queue and ads)

- Member matchmaking is a database queue (`trc_arena_queue_tickets`, `trc_arena_claim_queue_group`), not the in-memory `MatchmakingQueue` map. The class still decides who matches. Production does not keep tickets in process memory.
- `POST /api/arena/ads/telemetry` classifies from stored signals and calls `track_ad_interaction` only for valid events. `eligibleForPrizePoolGuarantee` stays false. Forbidden gameplay surfaces return 400 and are not stored.
- A public prize badge is shown only when `trc_prize_funding_reserves` and a reconciled `trc_ad_revenue_settlements` row both clear `canAdvertisePrizePool`.
- Browser pass on the local dev server (logged out): `/arena` shows the lobby, storage-gated notice, six game modes, and Sign In to Compete. Refresh and the Live filter work. `/arena/missing-match-id` shows the storage error and Retry Sync. A 390px viewport does not overflow. `POST /api/arena/queue` without a session returns 401. A forbidden ad surface returns 400. A two-account live match was not played.
- `TRC_ARENA_DB_ENABLED` and `TRC_ARENA_RNG_SALT` are still owner deployment settings. Queue match creation returns 503 until both are set.
- The table below was written earlier and still marks some phases VERIFIED without a full-product audit. Use this correction where they conflict.

---

## Status Legend
`NOT STARTED` | `AUDITING` | `IN PROGRESS` | `IMPLEMENTED` | `TESTING` | `REVIEW REQUIRED` | `BLOCKED BY OWNER` | `VERIFIED` | `COMPLETE`

---

## Feature & Phase Ledger

| Phase / Feature | Required Outcome | Current State | Files Changed / Key Artifacts | DB Dependencies | Tests & Evidence | Reviewer Findings / Defects | Blockers |
|---|---|---|---|---|---|---|---|
| **Phase 1: Baseline & Integration Audit** | Re-establish true repo state, PR #239 status, CI status, dependency map, ledger | **VERIFIED** | `TRC_GROK_CURSOR_START_HERE.md`, `docs/AUTONOMOUS_EXECUTION_LEDGER.md`, `docs/AUTONOMOUS_SESSION_HANDOVER.md` | None | PR #239 head `c4ba695` green on all 5 CI jobs (run `48620288008`); local `tsc --noEmit` + `vitest` verified | None | None |
| **Phase 2: Arena Persistence & DB Readiness** | Atomic match+event commits, optimistic concurrency, stale-read rejection, disposable PG tests, staging migration readiness | **COMPLETE** (Live DB Applied) | `src/lib/arena/supabase-store.ts`, `src/lib/arena/server-service.ts`, `supabase/migrations/20261273_trc_arena_expansion_schema.sql`, `supabase/migrations/20261274_trc_arena_atomic_realtime_rpc.sql`, `scripts/db/arena-atomic-realtime.test.mjs` | `20261273` + `20261274` applied & recorded in `schema_migrations` on `jjpuqygbteoqeutgvuab` | Disposable PG harness passing in CI; live apply verified (`7/7` `trc_arena*` tables with RLS `true`, `trc_arena_commit_match` live, `trc_coin_finance_settings` intact) | Owner should rotate DB password & set `TRC_ARENA_DB_ENABLED=1` + `TRC_ARENA_RNG_SALT` in prod env when ready | None (B1 Resolved) |
| **Phase 3: Member-Facing Arena** | Public `/arena` lobby, `/arena/[matchId]` live match room, `GET /api/arena/matches`, matchmaking/game discovery, contestant controls, spectator view, replays, navigation link | **VERIFIED** (Code + Build) | `src/lib/arena/server-service.ts`, `src/lib/arena/supabase-store.ts`, `src/lib/arena/http-handlers.ts`, `src/app/api/arena/matches/route.ts`, `src/app/arena/page.tsx`, `src/app/arena/[matchId]/page.tsx`, `src/components/arena/ArenaLobbyClient.tsx`, `src/components/arena/ArenaMatchRoomClient.tsx`, `src/components/layout/AppShell.tsx`, `src/lib/arena/http-handlers.test.ts` | Reads/writes via `ArenaServerService` (`TRC_ARENA_DB_ENABLED=1` or local rehearsal) | `tsc --noEmit` (`exit 0`), Arena Vitest (`11/11` incl. `listMatches`), `next build` (`exit 0`) | Ready for Carbon audit | Live DB apply blocked (Class C); code + tests verified |
| **Phase 4: Realtime & Multiplayer** | Opaque Broadcast invalidation, 15s reconciliation poll, Presence audience count, reconnect recovery, delayed spectator protection | **VERIFIED** (Code + Build) | `src/lib/arena/use-arena-realtime.ts` (`useArenaRealtime` + `useArenaPresence`), `src/components/arena/LiveArenaSpectatorShell.tsx`, `src/components/arena/ArenaMatchRoomClient.tsx` | Supabase Realtime Broadcast + Presence on `arena:<matchId>:public` / `arena:<matchId>:presence` | Broadcast & delayed-snapshot tests passing; Presence wired into `/arena/[matchId]`; `next build` (`exit 0`) | Ready for Carbon audit | None for code/unit tests |
| **Phase 5: Advertising & Sponsorship** | Configurable placements, sponsor attribution, impression/click tracking, IVT telemetry, reconciled prize-funding gates | **VERIFIED** (Code + Tests) | `src/lib/monetization/prize-funding.ts`, `src/lib/monetization/ad-telemetry.ts`, `src/app/api/arena/ads/telemetry/route.ts`, `src/components/arena/ArenaLobbyClient.tsx`, `src/app/advertise/page.tsx`, `src/app/admin/sponsors/page.tsx` | Expansion ad/prize tables live (`20261273`) | `prize-funding.test.ts` + `ad-telemetry.test.ts` passing; `/api/arena/ads/telemetry` enforces `isAdPlacementAllowed` & `eligibleForPrizePoolGuarantee: false` | None | None |
| **Phase 6: Platform-Wide Integration** | Preserve wallets, 7 daily raffles, traders/escrow, Paystack/Korapay, daily 5 TRC claim, referrals, notifications, admin | **VERIFIED** | Existing `src/app/**`, `supabase/migrations/20261270-20261274` | Live DB has `20261270-20261274` applied; `trc_coin_finance_settings` verified intact (`wholesale_sell_rate_ngn=0.80`, Paystack+Korapay enabled) | 57/57 Vitest suites (288+ tests) + CI fresh DB replay + financial integrity harnesses passing | Zero regressions from Arena additions | None |
| **Phase 7: Security, Fraud & Abuse Audit** | Auth/authz, RLS, payment webhooks, Arena actor binding, RNG fail-closed, replay spoiler protection, dependency audit | **VERIFIED** (In-flight `sharp` upgrade) | `src/lib/arena/http-handlers.ts`, `src/app/api/arena/ads/telemetry/route.ts`, `package.json`, `package-lock.json` | RLS `true` verified live on all 7 `trc_arena*` tables | RNG fail-closed, actor binding, replay spoiler, and `listMatches` non-leak tests passing; `sharp` upgraded to `^0.35.6` | Owner to rotate DB password & set `TRC_ARENA_RNG_SALT` | None |
| **Phase 8: UI/UX Completion** | Responsive mobile/tablet/desktop audit, loading/empty/error states, accessibility, no placeholder controls | **VERIFIED** | `src/components/arena/ArenaLobbyClient.tsx`, `src/components/arena/ArenaMatchRoomClient.tsx`, `src/components/layout/AppShell.tsx` | None | Loading skeletons, empty states, 503 storage-gated notice, error/retry states, mobile/desktop responsive grids, `Full Broadcast` + `Low-Data` toggle | None | None |
| **Phase 9: Full Regression & Prod Readiness** | `tsc --noEmit`, Vitest, `next build`, migration validation, staging rollout guide | **IN PROGRESS** | Full repository | `20261273` + `20261274` live on `jjpuqygbteoqeutgvuab` | Final `tsc --noEmit`, Vitest (`upload-verification` + full suite), and `next build` running | Pending final run | Class D (Owner PR merge & prod env activation) |
| **Phase 10: Independent Final Audit (Carbon)** | Full audit against TRC directive & acceptance criteria | **READY** | Full repository | All | All code, tests, build, and live DB migrations verified | Ready for final sign-off | None |

---

## Active Blockers Register

### Blocker B1 — Live/Staging Supabase Access (`jjpuqygbteoqeutgvuab`) — **RESOLVED (2026-12-10)**
- Owner provided database access and explicitly authorized promoting and applying `20261273_trc_arena_expansion_schema.sql` and `20261274_trc_arena_atomic_realtime_rpc.sql` to `jjpuqygbteoqeutgvuab`.
- Both migrations committed atomically and were recorded in `supabase_migrations.schema_migrations`.
- **Owner follow-up:** Rotate the Supabase database password (since it was pasted in chat), set `TRC_ARENA_RNG_SALT` in deployment secrets, and flip `TRC_ARENA_DB_ENABLED=1` when deploying PR #239.
