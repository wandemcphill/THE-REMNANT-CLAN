# TRC Arena - Penalty Clash: handover

Penalty Clash is now an independent TRC product at `/penalty-clash`. It has no Quiz dependency. The match is a
server-authoritative shootout that reuses the existing Arena CAS/seq/projection pipeline, and it renders in real Three.js
with the Mixamo characters that already ship with TRC.

Source: Google AI Studio ZIP `opengame-assets-hub.zip`. Branch: `feat/trc-penalty-clash`.

## 1. Verified vs local-only (read this first)

| Area | Status | Evidence |
| --- | --- | --- |
| Shootout rules engine (1-5 shooters + keeper, substitutions, sudden death, 9 zones, foot/run-up/technique, AI difficulties, forfeit/timeout) | **Verified (unit tests)** | `src/lib/penalty-clash/shootout.test.ts` |
| Arena integration (hidden selections, CAS/seq, per-attempt idempotency, projection privacy, timeouts, ratings exclusion) | **Verified (unit tests, in-memory Arena store)** | `arena-integration.test.ts`, `src/lib/arena/*.test.ts` |
| Service layer (practice/computer/career/rooms/tournaments, paid-flow guards, leaderboard channels) | **Verified against the in-memory store** | `service.test.ts` |
| Visual adapter privacy (reveal only from resolved attempts; scoreboard counts only watched kicks) | **Verified (unit tests)** | `visual-adapter.test.ts` |
| SQL migration `20261350` (tables, RLS/grants, paid RPCs, finalize, tournament completion, fixture check-in, cancel+refund, queue) | **Verified on a disposable local Postgres AND on production via a rolled-back run** | `scripts/db/penalty-clash-migration.test.mjs` ("all checks passed") |
| 3D scene boots in a real browser | **Verified (partly)**: real WebGL canvas, ~300 distinct colours per frame, animates frame-to-frame during a reveal, no context loss, kick-reveal state machine returns to selection. Checked on a temporary preview page driven by the production adapter (page removed). Screenshots were unavailable in this environment, so no visual/aesthetic review was done. | manual CDP sampling |
| `tsc --noEmit` | **Clean (0 errors)** at the last run | - |
| Dev-server compile + auth gating | **Verified**: `/penalty-clash`, `/penalty-clash/matches/x`, `/rooms/x`, `/tournaments/x` and `/admin/penalty-clash` compile and serve; `/api/penalty-clash/config` returns 401 when signed out. | HTTP probe |
| `next build` | **Fails, unrelated to Penalty Clash**: Turbopack cannot resolve a dynamic import inside `node_modules/ara3d` (imported by `src/games/japa/studio/world/araVehicleBridge.ts`, Japa). No Penalty Clash module appears in the error. Fix the Japa/ara3d import and re-run before release. | build log |
| Full-stack flows against real Supabase (sign-in, hub screens, paid flows, two-account rooms, tournaments end to end) | **NOT verified.** The dev environment points at a real Supabase project and I did not sign in, spend real balances or write to it. | - |
| Production smoke run (service layer on the real database) | **Verified for the free flows**, as member `tundeoni`, with the service key in the process environment only (never written to disk): computer match played to the end and finalised (idempotent on the second call), practice drill, private room create+cancel, tournament create+cancel, queue join/leave. Results landed in `trc_pc_matches` / `trc_pc_player_stats` with practice kept out of `overall`. **It found a real bug**: a shootout lost to the computer was not counted as played or lost (the SQL used `winner_user_id is not null`). Fixed in code, in the in-memory mirror, in the harness, and on production by migration `20261351` (plus a one-off correction of that account's own stats). | vitest + psql |
| Production DB | **Migration applied** (version `20261350`) on the owner's explicit instruction: dry-run in a rolled-back transaction, then one transaction. Verified read-only afterwards: 20 `trc_pc_*` tables, RLS on every one, 15 functions none callable by anon/authenticated/PUBLIC, one settings row with prices **disabled** and all fees 0, zero matches/paid operations/trophies/queue rows. The full DB harness was then run against production inside a transaction that is always rolled back (throwaway users, no real balance touched) and **passed**, then confirmed nothing persisted. | psql + harness |

Anything not in the "Verified" rows should be treated as local-only until the external steps in section 8 are done.

## 2. What was imported / adapted / reused

- ZIP game source -> `src/games/trc-penalty-clash/` (engine, characters, stadium, audio, replay, ceremony UI). The old
  dev panels (`CareerAndTournamentPanels`, `RecordsHub`) were removed; `index.ts` is a minimal barrel.
- Reused, not duplicated: Mixamo FBX (`/assets/mixamo/*`), stadium GLBs (`/assets/world/sports/*`). See
  `public/assets/trc-penalty-clash/ASSET_SOURCES.md`. Danfo's runtime is untouched.
- Server domain: `src/lib/penalty-clash/*` (rules, shootout engine, AI, roster, projection, arena engine adapter,
  service, memory + Supabase stores, tournaments, finalize, settings, runtime).
- Client product UI: `src/components/penalty-clash/*` (hub, team builder, play, career, rooms, tournaments, records,
  match room, payment confirmation) and `src/components/admin/AdminPenaltyClashDeskClient.tsx`.
- Pages: `/penalty-clash`, `/penalty-clash/matches/[matchId]`, `/penalty-clash/rooms/[roomId]`,
  `/penalty-clash/tournaments/[tournamentId]`, `/admin/penalty-clash`.

## 3. Quiz coupling removed / legacy replaced

- Penalty Clash roles come from shootout seating. `assignPenaltyRolesFromQuiz` (legacy) has no live caller and is
  commented as legacy; it remains so old tests and stored matches load.
- All entry points now start the new shootout: challenge accept (`/api/challenges/[token]/accept`), staff launch
  (`/api/arena/matches/launch`), hub. `LiveArenaSpectatorShell` mounts the 3D match room for shootout matches in place of
  the SVG stage; `ArenaMatchRoomClient` hides legacy penalty controls for shootouts; lobby card links to the hub.
- Private shootouts are hidden from the Arena lobby, snapshots return 403 to non-participants and non-staff cannot cancel.

## 4. APIs

`/api/penalty-clash/`: `config`, `team`, `team/characters`, `friends`, `practice`, `computer`, `career`, `career/identity`,
`rooms`, `rooms/join`, `rooms/[roomId]`, `rooms/[roomId]/[action]`, `invites/[inviteId]`, `tournaments`,
`tournaments/join`, `tournaments/[tournamentId]`, `tournaments/[tournamentId]/[action]`,
`tournaments/[tournamentId]/fixtures/[fixtureKey]/checkin`, `queue`, `matches/[matchId]`, `leaderboards`, `records`.
Admin: `/api/admin/penalty-clash` (pricing/settings, audited via `logAdminAudit`).
Match play itself uses the existing Arena endpoints (`/api/arena/matches/{id}/snapshot|actions`).

## 5. Data model (migration `supabase/migrations/20261350_trc_penalty_clash.sql` plus follow-up `20261351_trc_penalty_clash_stats_fix.sql`, additive)

Tables: `trc_pc_settings`, `trc_pc_settings_audit`, `trc_pc_lineups`, `trc_pc_characters`, `trc_pc_paid_operations`,
`trc_pc_rooms`, `trc_pc_room_invites`, `trc_pc_matches`, `trc_pc_attempts`, `trc_pc_substitutions`,
`trc_pc_career_identities`, `trc_pc_career_sessions`, `trc_pc_career_attempts`, `trc_pc_tournaments`,
`trc_pc_tournament_entries`, `trc_pc_tournament_fixtures`, `trc_pc_trophies`, `trc_pc_player_stats`, `trc_pc_queue_tickets`, `trc_pc_queue_assignments`.
RPCs (service_role only): `trc_pc_create_room_paid`, `trc_pc_create_tournament_paid`, `trc_pc_start_career_paid`,
`trc_pc_finalize_match`, `trc_pc_complete_tournament`, `trc_pc_fixture_checkin`, `trc_pc_cancel_tournament`, `trc_pc_queue_join/status/leave`, plus helpers. RLS is on for every
table; anon/authenticated have no write grants and no access to settings or paid operations.
No historical migration was edited.

## 6. Wallet / payments design

- Prices are server-controlled (`trc_pc_settings`; defaults: prices disabled, all fees 0). Changing a price bumps
  `pricing_version` and writes an audit row.
- Paid RPCs require explicit `confirm=true`, an `expectedAmount` equal to the server price, and an idempotency key (min length
  enforced). Debit and resource creation are one transaction; replays return the original result; the same key with
  different arguments is rejected. Only the ordinary spendable `trc_coin` balance is used and the fee is credited to
  `platform:trc_coin:fee`. No wagering, no entry fees, no prize pools. Free mode never touches the ledger.
- Paid: room creation, tournament creation (organiser pays), career session start.

## 7. Privacy / reconnection

Hidden selections live only in server state. `projectShootoutForViewer` returns only the viewer's own pick for the current
attempt, never the seed, and the client builds reveals only from resolved attempts. Reconnection reuses Arena snapshots,
`useArenaRealtime` invalidations and the 15 s poll. Career/computer/practice/room/tournament results never feed ranked human
ratings; leaderboards count only `quick_friendly`, `friend_room`, `tournament`.

## 8. External requirements before production use

1. ~~Apply the migration~~ **Done** on production (see section 1). The app does not use it until the flags below are set.
2. `20261275` (Arena base) was confirmed applied by a read-only query of the production schema.
3. **Not done (left for the owner):** set `TRC_ARENA_DB_ENABLED=1` and a stable secret `TRC_ARENA_RNG_SALT`. Leave `TRC_ARENA_REHEARSAL_MODE` off in production.
4. Leave fees at 0 / prices disabled until an admin sets them in `/admin/penalty-clash`.
5. Not done: the signed-in browser UI (needs a login session), two-account rooms/tournaments, and paid flows with a real balance (fees are 0 and prices disabled, so there is nothing to charge yet). Run a real signed-in, two-account end-to-end (rooms, paid flows, tournament with trophy) once the flags are on, using test balances. Not done: it needs the runtime flags, and the database-level rules are already proven by the harness.
6. Visual QA of the 3D scene on desktop and mid-range mobile (not done here; no screenshots were available).

## 9. Gaps closed in the follow-up pass

- **Quick match queue**: `trc_pc_queue_*` tables/RPCs (atomic pairing, oldest ticket first, blocks respected, one-shot assignment), `/api/penalty-clash/queue` (POST join, GET poll, DELETE leave) and a Quick match panel. Matches are `quick_friendly` and rated. Verified in the DB harness and `service.test.ts`.
- **AFK forfeit**: a human who is auto-selected 3 attempts in a row (`PC_AFK_FORFEIT_TIMEOUTS`) forfeits; locking in resets the streak; computer/practice never forfeit the human on a single miss. Verified in `shootout.test.ts`.
- **Tournament cancel refund**: `trc_pc_cancel_tournament` cancels and returns the creation fee atomically and exactly once (`trc_pc_paid_operations.refunded_at`). Verified in the DB harness and `service.test.ts`.
- **Ceremony date**: uses the persisted `completedAt` (set with the trophy) instead of `createdAt`.
- **3D loop**: pauses when the tab is hidden and resumes without a time jump.

## 9b. Known gaps (not hidden)

- Team presets are stored in localStorage; lineup saves are versioned server-side.
- The in-memory store is rehearsal-only.
- Career identity is set from the saved team.
- The strike and the dives use the supplied Mixamo soccer clips in `public/assets/trc-penalty-clash/motions/` (penalty kick, both diving saves, body block, the high leap, keeper idle, jog). Stand To Roll is a 4.3 m forward somersault and is not played. The trophy reach is still procedural.
- A goal plays the jump through the landing (about 1.1 s), then the locomotion walk. One-frame joint spikes are removed on retarget; a turn that continues is kept.
- Pre-existing, unrelated: other agents' uncommitted Ludo/Chase/raffle changes share the working tree.

## 10. Test commands

- `npx vitest run src/lib/penalty-clash` (50 tests across 4 files at the last run)
- `npx vitest run src/components/arena src/lib/arena src/lib/challenges src/lib/games/penalty-clash.test.ts src/lib/games/penalty-clash-stage.test.ts src/lib/monetization` (together with the Penalty Clash tests: 165 tests across 27 files, passed)
- DB harness (disposable loopback DB only; it refuses non-loopback URLs and rolls back):
  `TRC_TEST_DATABASE_URL=postgres://trc:trc@127.0.0.1:15432/trc_pc_test node scripts/db/penalty-clash-migration.test.mjs`
- `npx tsc --noEmit`
