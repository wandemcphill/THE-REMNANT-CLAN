# TRC Danfo — Test & Acceptance Report

**Branch:** `feat/danfo-playable-release-1`  
**Updated:** 2026-12-27 (Release Hardening Closure)  
**Test Hardware:** `Intel(R) Core(TM) i3-7020U @ 2.30 GHz` (`2C/4T`), `Intel(R) HD Graphics 620` (`1 GB` shared VRAM), `7.9 GB RAM`  
**QA Accounts:** `danfo_qa_v9@members.theremnantclan.local` (Host A), `danfo_qa_rival@members.theremnantclan.local` (Rival B), `danfo_qa_spectator@members.theremnantclan.local` (Spectator C) — **`PUT /api/danfo/career` intercepted; `0` wallet or career DB mutations**.

## 1. Automated Verification Summary

| Check | Command | Result |
|---|---|---|
| Production Next.js Build & TypeScript | `NODE_OPTIONS=--max-old-space-size=4096 npx next build` | **PASS** — `227/227` routes compiled, TypeScript clean (`2.2 min`) |
| Race Security Adversarial Suite | `npx vitest run src/games/trc-danfo/tests/raceSecurityAdversarial.test.ts` | **PASS** — `7/7` tests (non-host start, ownership spoof, outsider update, teleport `422`, countdown/lobby `409`, AI impersonation `403`, disconnect `409` + monotonic clamp) |
| Urban Environment Upgrade Test | `npx vitest run src/games/trc-danfo/tests/urbanEnvironment.test.ts` | **PASS** — `2/2` tests (`0` road-clearance violations, `26` draw calls `<= 32` budget) |
| Multiplayer Race State Machine | `npx vitest run src/games/trc-danfo/tests/multiplayerRace.test.ts` | **PASS** — `1/1` test |
| Full Repository Vitest Suite | `npm test` | **PASS** — `285 passed \| 1 skipped (286)` files, `1,881 passed \| 15 skipped (1,896)` tests (`336.88s`, `0` failures) |

## 2. Database Security & RLS Verification (Live `jjpuqygbteoqeutgvuab`)

Migration `supabase/migrations/20261402_trc_danfo_races_hardening.sql` applied live:
- Postgres `has_table_privilege` confirmed:
  - `authenticated`: `SELECT = true`, `INSERT = false`, `UPDATE = false`, `DELETE = false` on both `trc_danfo_races` and `trc_danfo_race_participants`.
  - `anon`: `SELECT = false`.
  - `service_role`: full privileges (used solely server-side via `src/lib/danfo/raceStoreAdmin.ts` after `supabase.auth.getUser()`).
- Direct authenticated JWT probes (no `service_role`): all 6 write attempts (`INSERT`/`UPDATE`/`DELETE` on both tables) returned Postgres **`42501`** (permission denied).
- Added nullable `pos_x`, `pos_y`, `pos_z`, `heading` (`double precision`) on `trc_danfo_race_participants` for live read-only 3D spectator tracking.

## 3. Live 3-Account Browser E2E Acceptance (`release-hardening-closure/`)

**Evidence Directory:** [`docs/visual-evidence/trc-danfo/release-hardening-closure/`](../../visual-evidence/trc-danfo/release-hardening-closure/README.md)  
*(Historical `batching-races-menus/verification_meta.json` preserved untouched.)*

| Step / Check | Result | Raw Observed Evidence |
|---|---|---|
| Player A creates race room in UI | **PASS** | Room **`AH7T4R`** (`Ojota Motor Park → Anthony Village`, `5,800 m`) |
| Player B joins by room code in UI | **PASS** | Both participants rendered with `LIVE PLAYER` badges |
| Invalid vehicle (`flying_tank`) | **PASS** | HTTP **`400`** |
| Non-host start attempt | **PASS** | HTTP **`403`** |
| Host start race | **PASS** | HTTP **`200`** (`3s` synced countdown) |
| Outsider / pre-race progress | **PASS** | HTTP **`409`** |
| Instant teleport + field-spoof attempt | **PASS** | HTTP **`422`** (rejected) |
| Independent driving + live sync HUD | **PASS** | Player A Danfo `14 km/h` (`11%` wear) & Player B Korope `15 km/h` (`4%` wear) synced |
| UI `Disconnect` → `409` → `Reconnect` | **PASS** | Progress while disconnected returned HTTP **`409`**; UI toggled cleanly |
| Player C read-only Spectator camera | **PASS** | **`READ-ONLY SPECTATOR CAMERA`**, `Controls locked: true`, `spectatorMutatedDriver: false`, locked to `(-237, 84)` |
| Paced finish & deletion guard | **PARTIAL** | Player A finished (`#1`, `0m`, `finished: true`, 25 ticks); Player B hit transient `TypeError: fetch failed` on tick 7 (`finalStatus: "racing"`); API returned **`409`** refusing mid-race deletion; admin cleanup ran afterward |
| Console errors | **NOTE** | `1` expected error (`409 Conflict` from intentional disconnected progress probe) |
| TRC Wallet isolation (`a, b, c`) | **PASS** | `walletsUnchanged: { a: true, b: true, c: true }` |

## 4. Performance Benchmark (Actual Authenticated Running Game — `Intel HD Graphics 620`)

| Metric | Pre-Batching (`a7af2e7`) | Post-Batching (`785fa81`) | Post-Closure (`05882f3`, Phase 4 + 5) |
|---|---|---|---|
| Moving Avg FPS | `9.4 FPS` | `8.5 FPS` | **`11.5 FPS`** (`10.3–11.5 FPS` range) |
| p50 Frame Time | `116.6 ms` | `116.7 ms` | **`83.4 ms`** |
| p95 Frame Time | — | — | **`132.9 ms`** |
| Draw Calls | `783` | `223` | `219–372` (`372` with `176` `SkinnedMesh`es active) |
| Rendered Triangles | `861,489` | `490k` | `589k–916k` (includes multi-part shopfronts/stalls/trees) |
| Adaptive Scale / Canvas | `1.0` | `1.0` | **`0.72` / `917×455`** |
| JS Heap | `99 MB` | — | **`111 MB`** |
| Urban Env Draw Calls / Violations | `26` / `0` | `26` / `0` | **`26` / `0`** |

> **Honest Verdict:** Real integrated-GPU FPS improved **+35%** (`8.5 → 11.5 FPS`, p50 `116.7 → 83.4 ms`) thanks to wall-clock adaptive resolution scaling and `SkinnedMesh` cull tightening, **but remains below the `30 FPS` target on `Intel HD Graphics 620`** due to `176` `SkinnedMesh`es (`~915k` tris). See `KNOWN_LIMITATIONS.md` for recommended next instanced-crowd LOD step.

## 5. Protected Assets

- `oshodi_core_lagos_world_v9.blend`: **`35,465,322` bytes** — **UNTOUCHED**.
- `oshodi_core_lagos_world_v9_tarmac_r1.blend`: **`36,510,570` bytes** — **UNTOUCHED**.
- `public/assets/world/oshodi_v9/`: **UNCHANGED**.
- `docs/visual-evidence/trc-danfo/batching-races-menus/verification_meta.json`: **UNCHANGED**.
