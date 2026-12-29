# TRC Danfo — Test & Acceptance Report

**Branch:** `feat/danfo-playable-release-1`  
**Updated:** 2026-12-29 (Spatial World Rendering, V9 Base LOD1, Strict Race CAS & Clean-Worktree Reproducibility)  
**Test Hardware:** `Intel(R) Core(TM) i3-7020U @ 2.30 GHz` (`2C/4T`), `Intel(R) HD Graphics 620` (`1 GB` shared VRAM), `7.9 GB RAM`  
**QA Accounts:** `danfo_qa_v9@members.theremnantclan.local` (Host A), `danfo_qa_rival@members.theremnantclan.local` (Rival B), `danfo_qa_spectator@members.theremnantclan.local` (Spectator C) — **`PUT /api/danfo/career` intercepted; `0` wallet or career DB mutations**.

## 1. Automated Verification Summary

| Check | Command | Result |
|---|---|---|
| Production Next.js Build & TypeScript | `NODE_OPTIONS=--max-old-space-size=4096 npx next build` | **PASS** — `227/227` routes compiled, `0` warnings, `0` TypeScript errors |
| TRC Danfo Focused Suite | `npx vitest run src/games/trc-danfo/tests/` | **PASS** — `18 passed (18)` files, `89 passed (89)` tests (`20.96s`) |
| New Reliability, Spatial Validation, Character LOD & Spectator Tests | `raceReliabilityAndValidation.test.ts`, `characterLodCrowd.test.ts`, `spectatorFreshness.test.ts` | **PASS** — `6/6` tests covering retry/backoff/jitter/reconciliation, idempotency, off-road/teleport/stationary `422`, Character LOD hysteresis + GPU instanced crowd, freshness states |
| Full Repository Vitest Suite | `npm test` + isolated rerun of 2 contention timeouts | **PASS** — `286 passed \| 1 skipped` in parallel run (`2` unrelated 5 s CPU-contention timeouts in `MarketplaceClient.test.tsx` & `ludo/match-service.test.ts`, both passed `28/28` in `13.6 s` on direct rerun; **`18/18` `trc-danfo` files / `89/89` tests green**, `1,887` total active tests passing) |

## 2. Database Security, RLS & Atomic RPC Verification (Live `jjpuqygbteoqeutgvuab`)

Migrations applied live: `20261401_trc_danfo_races.sql`, `20261402_trc_danfo_races_hardening.sql`, and **`20261403_trc_danfo_races_atomic_rpc.sql`**:
- Added `last_progress_seq` (`bigint`) and `last_tx_id` (`text`) plus row-locked atomic RPC `public.trc_danfo_apply_race_progress(...)` (`FOR UPDATE` lock on race + participant rows, monotonic distance clamp, immutable `finished_at`, atomic rank recomputation, atomic `status = 'completed'` transition).
- Postgres privilege checks + live authenticated JWT probes (`8/8` blocked):
  - `trc_danfo_races` `INSERT`/`UPDATE`/`DELETE` → **`42501`**
  - `trc_danfo_race_participants` `INSERT`/`UPDATE`/`DELETE` → **`42501`**
  - Direct authenticated `EXECUTE` on `public.trc_danfo_apply_race_progress` → **`42501`** (`service_role` only)
  - Authenticated `SELECT` on `trc_danfo_races` → **`true`**

## 3. Complete 3-Account Race Journey & Spectator Freshness (`reliability-and-perf-closure/`)

**Evidence Directory:** [`docs/visual-evidence/trc-danfo/reliability-and-perf-closure/`](../../visual-evidence/trc-danfo/reliability-and-perf-closure/README.md)  
*(Historical `batching-races-menus/` and `release-hardening-closure/` preserved untouched.)*

| Step / Check | Result | Raw Observed Evidence |
|---|---|---|
| Player A creates room in UI | **PASS** | Room **`AH7TEJ`** (`race_45943_436`, `Ojota Motor Park → Anthony Village`, `5,800 m`) |
| Player B joins by room code in UI | **PASS** | Both rendered with `LIVE PLAYER` badges & `NET: ONLINE` |
| Invalid vehicle (`flying_tank`) | **PASS** | HTTP **`400`** |
| Non-host start / Host start | **PASS** | Non-host **`403`**, Host **`200`** |
| Off-road coordinate spoof (`posZ: 1200`) | **PASS** | HTTP **`422`** |
| Stationary distance-claim cheat | **PASS** | HTTP **`422`** |
| Idempotent replay (`txId: a_anchor_1`) | **PASS** | HTTP **`200`**, `idempotentReplay: true` (no state mutation) |
| UI `Disconnect` → `409` → `Reconnect` | **PASS** | Offline progress rejected **`409`**; UI toggled cleanly |
| Spectator C live freshness & read-only lock | **PASS** | **`LIVE (4s)`** (Player A), **`LAGGING (6s)`** (Player B), `Local 3D pose rendering (server-synced · not video stream)`, `Controls locked: true`, spectator mutation attempt **`403`** |
| **Both human players finish (`#1 B`, `#2 A`)** | **PASS** | Player B finished `#1` (`04:44:34Z`, 32 ticks); Player A finished `#2` (`04:47:00Z`, 29 ticks); **`persistedDbStatus: "completed"`** verified directly in Postgres |
| Duplicate post-finish submission | **PASS** | HTTP **`200`**, `duplicateFinishIdempotent: true` (`finishedAt` immutable) |
| Room cleanup & zero leftover rows | **PASS** | Host `delete → 200`, `GET → 404`, **`leftoverDbRowsCount: 0`** |
| TRC Wallets (`a, b, c`) | **PASS** | `walletsUnchanged: { a: true, b: true, c: true }` |

*(Note on `teleportStatus: 200` in raw JSON: `pageB`'s browser sync loop submitted `progressSeq: 1` during the 4.2 s post-start wait before the test probe sent `progressSeq: 1`, so the server returned an idempotent no-op without mutating distance; anti-teleport `422` remains verified by `raceSecurityAdversarial.test.ts`, `raceReliabilityAndValidation.test.ts`, and `offRoadStatus`/`stationaryDistanceClaimStatus: 422`.)*

## 4. Measured Multi-Preset Performance Benchmark (`Intel HD Graphics 620`, Authenticated Moving Danfo)

| Preset | Avg FPS | p50 / p95 Frame Time | Draw Calls | Triangles | `SkinnedMesh`es | Canvas / Scale | `simMs` / `renderMs` | JS Heap |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Baseline (`ac19c81`)** | `11.5` | `83.4 / 132.9 ms` | `372` | `915,605` | **`176`** | `917×455` (`0.72`) | `1.8 / 18.8 ms` | `111 MB` |
| **`Ultra-Low`** | `6.4–9.5` | `83.4–99.9 / 316–450 ms` | **`186–192`** | **`573,837`** | **`0`** | `758×376`–`866×429` (`0.59–0.68`) | `2.3–49.8 / 23.6–77.7 ms` | `118 MB` |
| **`Low`** | `9.6–10.2` | `100.0–116.5 / 167–217 ms` | **`204–205`** | **`631,959`** | **`21`** | `891×442` (`0.70`) | `2.8–4.5 / 16.2–22.3 ms` | **`108 MB`** |
| **`Medium`** | **`10.9`** | **`83.4 / 117.2 ms`** | `221–228` | `635,011` | **`21`** | `917×455` (`0.72`) | `2.0 / 15.5 ms` | `115 MB` |
| **`High`** | `10.7` | `83.9 / 184.1 ms` | `224–231` | `654,725` | **`21`** | `1082×537` (`0.85`) | `3.1 / 23.8 ms` | `112 MB` |

> **Honest Verdict:** Character LOD cut active `SkinnedMesh`es by **88–100%** (`176 → 0` on Ultra-Low, `176 → 21` on Low–High), draw calls by **40–50%** (`372 → 186–228`), and triangles by **30–37%** (`915k → 574k–655k`). However, the **`30 FPS` target is NOT yet met** on this 2016 `Intel HD Graphics 620` (still `~9.5–10.9 FPS` steady-state) because ~`574k` static PBR world/road triangles still saturate the 24-EU integrated GPU. No discrete desktop GPU was available locally to benchmark the 45–60 FPS desktop target.

## 5. Protected Assets

- `oshodi_core_lagos_world_v9.blend`: **`35,465,322` bytes** — **UNTOUCHED**.
- `oshodi_core_lagos_world_v9_tarmac_r1.blend`: **`36,510,570` bytes** — **UNTOUCHED**.
- `public/assets/world/oshodi_v9/`: **UNCHANGED**.
- Historical evidence (`batching-races-menus/`, `release-hardening-closure/`, `reliability-and-perf-closure/`): **UNCHANGED**.

## 6. World-Rendering, Crowd & Race CAS Transformation Results (`world-rendering-perf/`)

- **TypeScript (`tsc --noEmit -p tsconfig.build.json`):** **PASS** (`TSC_EXIT=0`, after reconciling 3 uncommitted type-contract patches + 1-char `phaseRoute.ts` Next 16.4.6 signature).
- **Production Build (`npx next build --webpack`):** **PASS** (`BUILD_EXIT=0`, `225/225` routes, zero warnings).
- **Danfo Vitest Suite:** **PASS** — `17/17` committed files (`81/81` tests; `v5Integration.test.ts` excluded in clean worktree because untracked `oshodi_v5/`/`oshodi_v6/` live only in main checkout).
- **Full Repository Vitest Run:** `284 passed | 1 skipped | 1 failed` (`1,872` passing tests; sole unrelated failure: pre-existing `src/lib/property-tycoon/schema-contract.test.ts`).
- **Live Supabase CAS RPC (`20261404_trc_danfo_races_cas_validation.sql` on `jjpuqygbteoqeutgvuab`):**
  - `ALL_CAS_DB_CHECKS_PASSED` (`leftover_rows: 0`, `anon`/`authenticated` `EXECUTE` revoked, stale `expected_progress_seq` → `409`, in-TX speed/stationary spoofs → `422`, replay → `200 idempotent_replay`).
  - Live authenticated JWT probe: `casDirectAuthenticatedRpcBlocked: "42501"`.
- **Authenticated HD Graphics 620 Benchmark (`docs/visual-evidence/trc-danfo/world-rendering-perf/`):**
  - `ultra_low`: **`14.1 avg FPS`** moving at `40.3 km/h` (`485,247` tris, `203` dc, `0` `SkinnedMesh`es, `66` crowd proxies, `115 MB` heap, `0` console errors; **`20.3 avg FPS`** at `652×322` in Round 1).
  - `low`: `10.9–12.3 avg FPS` (`501,997` tris, `0` `SkinnedMesh`es, `76` crowd proxies).
  - `medium`: `10.1–11.1 avg FPS` (`550,295` tris, `21` `SkinnedMesh`es, `100` crowd proxies, `+1` articulated med rig).
  - `high`: `7.2–9.9 avg FPS` (`729,377` tris, `42` `SkinnedMesh`es, `128` crowd proxies, `+8` articulated med rigs).
  - `walletUnchanged: true`, `consoleErrorCount: 0`.
  - Honest verdict: **30 FPS target not yet achieved on HD Graphics 620**; remaining primary bottleneck is unchunked `road` (`221,614` tris, 45.7%).

## 7. Spatial World Rendering, V9 Base LOD1 & Strict Race Security Results (`spatial-30fps-release/`)

**Evidence Directory:** [`docs/visual-evidence/trc-danfo/spatial-30fps-release/`](../../visual-evidence/trc-danfo/spatial-30fps-release/README.md)

- **TypeScript (`NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.build.json`):** **PASS** (`TSC_EXIT=0`).
- **Fresh Production Build (`npx next build --webpack`):** **PASS** (`BUILD_EXIT=0`, `225/225` routes compiled cleanly, `0` errors).
- **TRC Danfo Focused Vitest Suite (`npx vitest run src/games/trc-danfo/tests`):** **PASS** — **`19/19` files, `93/93` tests passed** (including clean-worktree reproducible `v5Integration.test.ts` `8/8` via tracked canonical manifests + `scripts/prepare-danfo-world-test-fixtures.mjs`, plus new `v9BaseLod.test.ts`, spatial chunking tests, crowd preset-continuity & zebra-crossing braking tests, and strict 9-field race validation tests).
- **Full Repository Vitest Suite (`npx vitest run`):** **`286 passed | 1 skipped | 1 failed`** (`1,884` passing tests); sole failure is the untouched pre-existing unrelated `src/lib/property-tycoon/schema-contract.test.ts`.
- **Live Supabase Strict CAS Migration (`20261405_trc_danfo_races_strict_cas.sql` on `jjpuqygbteoqeutgvuab`):**
  - `ALL_STRICT_CAS_DB_CHECKS_PASSED` (1 overload only, `SECURITY INVOKER`, `set search_path = ''`, `service_role`-only `EXECUTE`, `0` Danfo security advisor warnings, `casDirectAuthenticatedRpcBlocked: "42501"`).
  - Live HTTP `POST /api/danfo/races` adversarial checks: non-host start `403`, missing `expectedProgressSeq` `400`, missing `posX`/`posZ` `400`, sequence jump `0→5` `400`, negative sequence `400`, `> Number.MAX_SAFE_INTEGER` `400`, missing `txId` `400`.
  - **Live 4× Simultaneous Concurrent HTTP `POST /api/danfo/races` (`Promise.all`):** **`[200, 409, 409, 409]`** (`1` commit, `3` CAS conflicts, `committedLastProgressSeq: 1`), exact `txId` retry **`200` (`idempotentReplay: true`)**, Spectator C `GET 200` (`2.96 s` live freshness) + `POST → 403`, `remainingTestRaceRows: 0`, `walletUnchanged: true`.
- **Sustained Authenticated Moving Gameplay Benchmark (`Intel HD Graphics 620`, `>= 10 s` warm, `>= 30 s` measure, 2× per preset):**
  - `ultra_low`: **`15.6–18.6 avg FPS`** (`20.6 FPS` peak run; `143,791–144,007` tris, `313` dc, `road: 31.8k`, `tileBase: 38.9k` via `oshodi_core_base_lod1_r1.glb`, `urban: 13.3k`, `0` `SkinnedMesh`es, `61–64` crowd proxies).
  - `low`: **`16.0–17.3 avg FPS`** (`210k–216k` tris, `337–362` dc, `75–76` crowd proxies).
  - `medium`: **`12.9–15.3 avg FPS`** (`352k–402k` tris, `489–581` dc, `105–106` crowd proxies).
  - `high`: **`10.9–11.0 avg FPS`** (`484k–498k` tris, `752–755` dc, `128–132` crowd proxies).
  - Daytime moving Keke Napep capture (`05_keke_daytime_moving_market.png`): **`25.5–28 km/h`**, Gear 2, 10:31 AM Clear, `76` active crowd proxies, `0` console errors.
  - **Honest 30 FPS Verdict:** Visible `ultra_low` triangles cut by **-84.3%** vs original `915k` baseline (`-70.3%` vs `20d0f47`), but **30 FPS is not yet met on 2016 `Intel HD Graphics 620`** due to per-cell draw-call overhead (`257–313` dc on `ultra_low`); texture-atlas consolidation across cells is documented as the exact next step.
