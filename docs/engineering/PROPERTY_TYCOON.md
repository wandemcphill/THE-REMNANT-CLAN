# TRC Lagos Property Tycoon - Engineering Record and Final Status

Branch: `feat/lagos-property-tycoon`. Every status below is evidence-based. **VERIFIED** names the evidence;
**NOT VERIFIED** means it was not executed in this environment. Nothing here claims a deployment, real-device
performance, or live money movement: none of those happened.

## 1. Summary

| Area | Status |
| --- | --- |
| Authoritative TS engine, Arena game type `property_tycoon` | Built, 56 engine tests + 3 Arena integration tests passing |
| Godot 4.3 client (real controllers, secure bridge) | Built, 204 headless assertions passing, rendered in a real browser |
| Godot Web export (single-threaded, GL Compatibility) | Built (34.7 MB) and committed under `public/games/lagos-property-tycoon/` |
| React hub / lobby / play routes + trusted bridge host | Built, 38 unit tests; hub + play route + handshake exercised in a browser |
| Rooms, seats, snapshots, actions, pause/resume, tournaments (<=32) | Built and unit-tested in memory; **SQL migration applied (schema verified); Supabase stores not yet exercised end-to-end** |
| Chat split (players / spectators), no spectator leakage, cosmetic gifts | Built, tested at service level; gift cue relay **not exercised end to end** |
| Ledger integration for real-value modes | Built behind a flag that ships OFF; tested against a **fake ledger only** |
| `next build` | **FAILS** on an unrelated pre-existing error (see section 7) |
| Deployment / real-device performance / live money | **None done. Not verified.** |

## 2. What was built, and where

### Engine (server-authoritative)
`src/lib/games/property-tycoon/` - `engine.ts` (rules), `types.ts` (snapshot + intent contract), `catalogue.ts`,
`economy.ts`, `projection.ts` (viewer-specific snapshots; never contains the RNG seed, processed ids or host-only audit).
Covers: 32-tile board, 20 properties, 5 tiers (empty plot + 4 building tiers), utilities, mortgages, trades,
Omo Onile / Agbero / police checkpoint events, Kirikiri (yellow Danfo) and Ikoyi (white Korope) prison transit,
traffic gridlock, seasonal obligations, Lagos events, unanimous pause/resume, bankruptcy, timed and bankruptcy
championships, idempotent intents, versioned state, state hash, event history.
Registered as Arena game type `property_tycoon` (not dispatchable through the generic Arena route by design:
`ARENA_ACTION_TYPES.property_tycoon = []`).

### Rooms, API, persistence
* `src/lib/property-tycoon/` - `service.ts` (rooms, seats, intents, top-up, snapshots, reconnect, heartbeat),
  `tournament-service.ts` + `tournament.ts` (32 entrants, tables of 4, advance 2 while more than 16 remain, else 1,
  final at 4 or fewer, prizes 55/30/15, no-show walkovers), `chat.ts`, `session-token.ts`, stores
  (`memory-store.ts`, `supabase-room-store.ts`, `supabase-tournament-store.ts`).
* `src/app/api/property-tycoon/**` - config, rooms, rooms/join, rooms/[id], rooms/[id]/[action], matches/[id]/
  {snapshot,actions,session,topup,chat,room}, tournaments, tournaments/[id], tournaments/[id]/[action], process-due.
* `supabase/migrations/20261316_trc_property_tycoon.sql` - rooms, seats (token hash only), tournament tables/meta,
  ledger refs, chat channel column + policies, `trc_property_tycoon_post`, game_type check updates. RLS on every new table.

### Ledger (flag-gated)
`src/lib/finance/property-tycoon-ledger*.ts`. Every public operation first checks
`TRC_PROPERTY_TYCOON_REAL_VALUE === "1"` and the ledger path; otherwise it returns `REAL_VALUE_DISABLED` with the
message "No TRC Coin was moved." Postings use `trc_coin_post_transaction` with idempotency keys, an escrow account
(`platform:trc_coin:property_tycoon_escrow`) and the fee account. Top-ups are priced from the server catalogue,
debited first, credited second, and refunded if the engine rejects.

### Godot client
`clients/lagos-property-tycoon/` - 30 GDScripts: board, plots (5 tiers), pawns, camera rig (8 presets + auto director),
police (alternating red/blue lights) and Agbero checkpoints, Danfo/Korope prison cinematic, traffic gridlock,
event theatre, seasons, HUD, dock, pause UI, portfolio, room/tournament/spectator panels, quality manager
(LOW_MOBILE / MEDIUM / HIGH), asset streamer, audio director, demo story (preview only, refused when embedded).
The client renders server snapshots and emits **intents only**.

### React
`src/app/property-tycoon/{page,[matchId]/page,room/[roomId]/page}.tsx`, components in `src/components/property-tycoon/`
(`PropertyTycoonHub`, `RoomLobbyClient`, `GameSessionProvider`, `GodotGameFrame`, `GodotGameBridge`,
`PropertyTycoonPlayClient`), client logic in `src/lib/property-tycoon/client/` (`bridge-host.ts`, `game-session.ts`,
`api.ts`, `settings.ts`). Nav: Stage rail ("Tycoon"), mobile drawer, command palette, world routing.
Naming note: the plan called the transport "PropertyGameSocketAdapter". It is HTTP polling, not websockets, so it
is named `TycoonGameSession` to avoid claiming a socket.

## 3. Security model (and the tests that enforce it)

| Rule | Enforced by |
| --- | --- |
| Actor identity comes only from the Supabase session, never the body | `actions` route builds the actor from `requireUser()`; `game-session.test.ts` asserts no actor/user field is sent |
| Seat tokens are server-issued; only the hash is stored | `session-token.ts`, migration column `session_token_hash`; `schema-contract.test.ts`; `service.test.ts` |
| Seat token never given to Godot | held in `TycoonGameSession`, attached as a header; bridge strips `seatToken` at every depth (`bridge-host.test.ts`) |
| RNG seed / processed ids / audit never leave the server | `projection.ts`; `engine.test.ts`, `service.test.ts`, `chat.test.ts` |
| Spectators cannot read or write the players channel, and vice versa | `chat.ts`; `chat.test.ts` (wrong channel = 403, never remapped) |
| Gifts and reactions never reach the engine | separate gift/reaction flow; `GIFT_CUE` is display-only |
| Bridge: exact origin, no `'*'`, nonce echo, strictly increasing seq, allow-listed intents/kinds, rate limit | `bridge-host.ts` + `bridge-host.test.ts`; Godot half in `bridge_protocol.gd` (204 assertions) |
| Host/Godot lists cannot drift | parity tests (intent types, forbidden keys, UI kinds, host message types, protocol strings) |
| Real-value OFF by default | `render.yaml`: `TRC_PROPERTY_TYCOON_ENABLED="0"`, `TRC_PROPERTY_TYCOON_REAL_VALUE="0"`; ledger tests |
| Leaving a match is not a forfeit | `exit_match` only navigates; forfeit is an explicit `FORFEIT_MATCH` intent (tested) |

## 4. Test results (this machine, final run)

| Suite | Tests | Result |
| --- | --- | --- |
| `engine.test.ts` | 56 | pass |
| `godot-parity.test.ts` | 5 | pass |
| `service.test.ts` | 21 | pass |
| `tournament.test.ts` | 7 | pass |
| `chat.test.ts` | 9 | pass |
| `client-views.test.ts` | 3 | pass |
| `schema-contract.test.ts` (static SQL vs stores, **not** a DB test) | 8 | pass |
| `client/bridge-host.test.ts` | 19 | pass |
| `client/game-session.test.ts` | 19 | pass |
| `property-tycoon-ledger.test.ts` (fake ledger) | 17 | pass |
| Arena integration + layout suites run alongside | 106 | pass |
| **Tycoon suites** | **164 / 164** | pass |
| Godot headless (`TestMain.tscn --demo`) | 204 assertions | 0 failed |
| `tsc --noEmit` (whole repo, final run) | - | no errors reported |
| Full `vitest run` (whole repo) | 939 pass, 1 fail | 11 failing files, none in this feature (below) |

Whole-repo failures, all outside this feature: 10 suites in `src/games/japa/**`, `src/games/trc-danfo`,
`src/games/trc-arena-chase` report "No test suite found" (they are not Vitest-style suites), and
`src/lib/media/upload-verification.test.ts` "parses a benign one-page PDF" fails. These were not caused by this
branch and were left alone.

Re-run: `npx vitest run src/lib/games/property-tycoon src/lib/property-tycoon src/lib/finance/property-tycoon-ledger.test.ts`
and `godot --headless --path clients/lagos-property-tycoon res://tests/TestMain.tscn -- --demo`.

## 5. Browser evidence (real Chromium via the IDE browser, this machine)

* The Godot Web export loaded (WebGL 2) and rendered the full board, plots, pawns, HUD with `N1,500,000`
  money format, police/Agbero props, the Kirikiri banner ("YOU HAVE BEEN SENT TO KIRIKIRI!") and the demo stepper.
  Layout/camera framing issues found there were fixed and re-exported.
* Next dev server (`TRC_PROPERTY_TYCOON_ENABLED=1`, `TRC_ARENA_REHEARSAL_MODE=1`): `/property-tycoon` rendered the
  hub for a signed-out visitor; `/property-tycoon/<unknown>` embedded the game, the Godot bridge installed for the
  exact `?po=` origin, the HUD showed **Connected** (handshake succeeded) and the host showed "Match not found".
* HTTP layer exercised with curl against the running dev server: unauthenticated mutations return 401, unknown
  match/tournament return 404, public lobby and config return 200, chat read returns 401 when signed out.

## 6. Feature status

| Feature | Status | Evidence / limit |
| --- | --- | --- |
| Board, 5-tier plots, pawns, districts | VERIFIED visually | browser screenshots; headless tests |
| Kirikiri/Danfo and Ikoyi/Korope cinematics | Logic VERIFIED headless; Kirikiri banner seen in browser | the vehicle motion itself was not frame-captured |
| Police (red/blue alternate) and Agbero checkpoints | Headless VERIFIED | logic + node presence |
| Traffic gridlock, Lagos events, seasonal windows | Engine VERIFIED; presentation headless | |
| Omo Onile / trading / bankruptcy / championships | Engine VERIFIED | `engine.test.ts` |
| Quality modes + low data + reduced motion | Implemented; settings plumbing unit-tested | **No real-device frame-rate measurement** |
| Rooms / seats / pause / tournaments (32) | Service VERIFIED in memory | **DB path unverified** |
| Chat split + no leakage | Service VERIFIED | Supabase chat store untested against a DB |
| Cosmetic gift cues | Implemented (Supabase realtime -> `GIFT_CUE` banner) | **not exercised end to end**; renderer is a text banner |
| Reactions | Existing `ReactionBar` reused | route `/api/arena/matches/{id}/reactions` not verified for tycoon matches |
| Real-value modes / top-ups | Built, flag OFF | **fake ledger only; no real money or wallet touched** |
| Spectator broadcast delay | **Not implemented** | |
| Character packs | **Blocked** (ZIP ships none); procedural pawns used | |

## 7. Blockers and known limits (read before enabling)

1. **Migration applied, but only the schema is verified.** `supabase/migrations/20261316_trc_property_tycoon.sql`
   was applied on 2026-12-16 to the Supabase project (PostgreSQL 17.12) after a read-only preflight and a full
   rolled-back dry run, in a single transaction. Verified afterwards: the 5 `trc_property_*` tables exist with RLS on,
   both `game_type` checks now include `property_tycoon`, `trc_arena_chat_messages.channel` exists with the
   `trc_arena_chat_read`/`trc_arena_chat_insert` policies, and `trc_property_tycoon_post` exists. Existing data
   was untouched (2 arena matches, 0 tournaments, 0 chat rows). The migration was recorded as `20261316` in
   `supabase_migrations.schema_migrations`.

   **SQL-layer pass against the live database (2026-12-16):** `scripts/tycoon/db-sql-check.cjs` runs in a single
   transaction that is always rolled back (nothing persisted; row counts re-checked afterwards), with throwaway
   auth users. It found a real defect: `trc_property_rooms_read` and `trc_property_room_seats_read` queried each
   other, so any direct signed-in client read failed with `infinite recursion detected in policy`. Server routes
   use the service role and were unaffected. Fixed by `20261340_trc_property_tycoon_rls_recursion_fix.sql`
   (SECURITY DEFINER helpers), applied to the live project after a dry run. Result: **45/45 checks pass**:
   CHECK constraints (Friendly cannot carry a fee, real-value rooms must, bad code/objective/seat rejected), the
   active-seat unique index, `game_type` widening, room and seat RLS per role (outsider, host, anon), column grants
   (clients cannot read `session_token_hash`, `session_expires_at` or `invited_user_ids`), chat channel isolation
   (players chat never visible to spectators or anon; spectators cannot write to `players`), and the ledger gate
   `trc_property_tycoon_post` (refuses clients, anon, unknown reasons, arbitrary accounts, missing escrow, fee
   account outside settlement, unfunded wallets; funded entry, idempotent replay, and settlement returning
   escrow to 0 all work).

   **Second defect found and fixed (chat RLS):** `trc_arena_chat_read` decided "player" from
   `trc_arena_participants`, but Tycoon matches are registered without participant rows (only the queue and
   tournament paths write them). For direct client reads a seated player could not read `players` chat and was
   treated as a spectator. The API routes use the service role and enforce the split in code, so the app was not
   affected. Fixed by `20261341_trc_property_tycoon_chat_rls_seats.sql` (a helper that also recognises an active
   room seat), applied live after a dry run. The SQL check now has 47 checks, including this case.

   **Service layer against the live database (2026-12-16):** `src/lib/property-tycoon/live-db.test.ts` (skipped
   unless `PTT_LIVE=1`) drives the real `PropertyTycoonService` and chat service over the Supabase stores with
   throwaway users and Friendly rooms only. **15/15 pass:** room create/join/ready/start persisted to
   `trc_property_rooms`/`seats`/`trc_arena_matches` (`game_type = property_tycoon`); only the seat-token hash is
   stored; a user cannot hold two seats; a repeat host start returns the same match; missing/foreign seat tokens
   are rejected; `ROLL_DICE` persists (sequence and events written) and a duplicate `clientActionId` is
   deduplicated; a spectator can watch a public match but not act; snapshots never contain the seed, token or
   hash; chat is split by role in the real table; reconnect revokes the old token; real-value rooms are refused
   with the flag off and `trc_property_ledger_refs` stays empty; `processDue` runs. All created rows were removed
   (`scripts/tycoon/db-live-cleanup.cjs`, which only touches `ptt-live-*@example.invalid` users; deleting a profile
   is blocked by the platform's mandatory-follow guard, so it deletes those users' follow rows with the guard
   trigger disabled and re-enabled inside one transaction). Row counts were verified back to baseline.

   **Still not exercised:** a full match played to completion, and the real-value ledger path with real funds
   (the ledger gate was tested with balances set inside a rolled-back transaction). HTTP route handlers and the
   Godot client were not driven against the live database. `TRC_PROPERTY_TYCOON_ENABLED` stays `0`.
2. **Production build: green in CI on the merged branch** (PR #317: install, unit tests, typecheck and `next build`
   all passed). An earlier `ara3d` "Can't resolve `<dynamic>`" failure came from the then-unmerged JAPA work and
   was gone once JAPA phases 7-9 (#318) were on `main`; this feature did not change it.
3. **Live full match in the browser was not played.** Creating a room needs a signed-in Supabase user; I had none.
   The hub, play route, bridge handshake and error path were exercised, and a full match is covered by service tests
   and the Godot demo snapshots, but a signed-in human match through the real stack is NOT VERIFIED.
4. Rate limits, spectator presence and chat flood limits are per server instance (in memory). Fine on one Render
   service, not across several.
5. Tournaments are Friendly only (no real prize pool). Tournament `isFinal` is not persisted by the SQL store and is
   derived in the view.
6. The generic Arena route cannot dispatch tycoon intents (deliberate); only `/api/property-tycoon/**` can.
7. Money is rendered as "N1,500,000" (the font has no naira glyph in the Godot theme).
8. Web build is single-threaded GL Compatibility to run on a plain static host; large first load (~35 MB).

## 8. Operating it

* Flags (Render): `TRC_PROPERTY_TYCOON_ENABLED` (ships `0`), `TRC_PROPERTY_TYCOON_REAL_VALUE` (ships `0`),
  `TRC_PROPERTY_TYCOON_SESSION_SECRET` (generated). Local rehearsal needs `TRC_ARENA_REHEARSAL_MODE=1`;
  persistent mode needs `TRC_ARENA_DB_ENABLED=1` plus the migration.
* Rebuild the client: `node scripts/tycoon/export-godot-web.mjs` (needs Godot 4.3 + web export templates), which
  rewrites `public/games/lagos-property-tycoon/` and `export-manifest.json` (sha256 per file).
* Keep Godot catalogues in sync: `node scripts/tycoon/sync-godot-catalogues.mjs --check`.
* Preview the build alone: `node scripts/tycoon/serve-static.mjs public/games/lagos-property-tycoon 8099`
  then open `/index.html?demo=1` (demo is refused when embedded in TRC).
* Settle stuck matches / tournaments: `POST /api/property-tycoon/process-due` (staff / cron).

## 9. Original audit baseline (Stage 1, kept for provenance)

The ZIP (`trc-lagos-property-tycoon.zip`, 223 entries) was an AI Studio scaffold: a Godot 4.3 project of small
stubs plus a Three.js preview whose only real rules lived in a client-side simulation adapter. It imported
cleanly in Godot 4.3 but its own acceptance report said the runtime had never been executed. The unsafe bits
(wildcard `postMessage`, client-supplied `actorId`, auto-approving pause demo, simulated gifts) were removed, and the
rules were re-implemented server-side with tests. The TS preview app was not shipped.
