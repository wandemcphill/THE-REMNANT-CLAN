# TRC Danfo — Test & Acceptance Report

**Branch:** `feat/danfo-playable-release-1`  
**Verification Date:** 2026-12-26  
**Authenticated QA Account:** `danfo_qa_v9@members.theremnantclan.local` (`PUT /api/danfo/career` intercepted; `0` DB/wallet mutations)

## 1. Automated Verification Results

| Check | Command | Result |
|---|---|---|
| Full Repository Vitest Suite | `npm test` | **PASS** — `281 passed \| 1 skipped (282)` files, `1,867 passed \| 15 skipped (1,882)` tests |
| TRC Danfo Focused Suite | `npx vitest run src/games/trc-danfo/tests/` | **PASS** — `13 passed (13)` files, `75 passed (75)` tests |
| TypeScript & Next.js Production Build | `NODE_OPTIONS=--max-old-space-size=4096 npx next build` | **PASS** — `227/227` routes compiled (including `/api/danfo/conditions` and `/api/danfo/races`), TypeScript check passed |

### New Phase Test Suites Added
- `urbanEnvironment.test.ts` (`2` tests): zero road-clearance violations, low draw-call count, night lighting toggle, `nudgeOffMappedRoads`.
- `expandedGeography.test.ts` (`3` tests): all `152` V9 core segments preserved, `>50 km` real OSM roadway (`67.38 km`), merged mesh + urban draw-call budget, `360 m` & `980 m` boundary checks.
- `trafficBehaviour.test.ts` (`2` tests): smooth multi-lane overtaking without oscillation/teleportation, breakdown kerb pull-over & hazard state, pedestrian zebra-crossing yield.
- `navigationEngine.test.ts` (`3` tests): turn-by-turn steps, hazard tagging, off-route detection, rerouting, arrival detection, kerb pull-over offset.
- `passengerAndEconomy.test.ts` (`3` tests): partial group acceptance (`1..min(groupSize, freeSeats)`), multi-destination itinerary grouping, daily P&L breakdown, contextual conductor dialogue.
- `decisionQueue.test.ts` (`2` tests): single-modal priority queue ordering, critical preemption, cooldown deduplication, expiry.
- `weatherAndConditions.test.ts` (`2` tests): 5 day periods, 3 seasons, heavy rain & harmattan visibility reduction, flood defects & speed penalties.
- `advertisingAndTargeting.test.ts` (`2` tests): exact slot → district → platform fallback, start/end schedule days, `frequencyWeight` rotation.
- `multiplayerRace.test.ts` (`1` test): create, join, host-only start, ranking, disconnect/reconnect, completion, `isSimulatedAi` honesty flag.

## 2. Live Authenticated Gameplay & API Verification (`http://localhost:3005/danfo`)

- **Console / Page Errors:** `0`
- **Wallet Integrity:** `walletBefore: 0`, `walletAfter: 0`, `walletMutated: false`
- **Expanded Road Asset Load:** `oshodi_ikeja_lanes_v2.json` → HTTP `200` (`482` segments, `67.38 km` measured EPSG:32631, `465,533 m²` tarmac, `181` junction aprons, `13` real OSM bus stops, `17` static draw calls)
- **Urban Environment Runtime:** `379` streetlights, `1,284` power poles, `896` overhead cable spans, `84` traffic lights, `6` green directional signs, `271` kiosks, `47` market stalls, `398` compound walls, `2` checkpoint booths, `336` trees, **`0` road-clearance violations**, **`26` draw calls**, `93,400` tris (after `560 m` detail-radius trim)
- **`GET /api/danfo/conditions?day=18&minutes=960`:** HTTP `200`, `weatherSource: "SIMULATED"`, `trafficSource: "SIMULATED"`, `season: "Rainy Season"`, `visibilityM: 95`, `defectsCount: 8`
- **`POST /api/danfo/races` (`action: "create"`):** HTTP `200`, `roomCode: "AH7T8Z"`, `persistenceMode: "server_memory"`, `participantCount: 2`, `hasSimulatedAiFlag: true`
- **Vehicles & Weather Tested Live:** Moving `yellow_danfo` (`18.6` / `23.9 km/h`), `white_korope`, moving `keke_napep` (`9.8 km/h` in `heavy_rain`), opaque 482-segment Interactive OSM Map modal, Oshodi Market corridor, aerial expanded view

## 3. Performance Measurements (Local Integrated GPU, `1280×720`, Edge WebGL)

| Metric | Initial Expanded Capture | Post-Trim Polish Capture |
|---|---|---|
| Urban Env Triangles | `175,960` | **`93,400` (-47%)** |
| Moving Danfo Rendered Triangles | `944,049` | **`861,489`** |
| Used JS Heap | `114 MB` | **`99 MB`** |
| Moving FPS / p50 Frame Time | `10.1 FPS` / `100 ms` | `9.4 FPS` / `116.6 ms` |
| Static Road Draw Calls | `17` | `17` |
| Urban Instanced Draw Calls | `26` | `26` |

> **Honest Perf Note:** Road + urban geometry stays at just **`43` combined draw calls**, and JS heap stays under `100 MB`. On the local integrated GPU with all V9 buildings, rigged characters, and `482` segments loaded, software/iGPU frame rates average ~`9.4–10.1 FPS` (target 30–60 FPS on desktop GPUs requires subsequent V9 building tile draw-call batching).

## 4. Protected Asset Verification

| File | Size (Bytes) | Status |
|---|---|---|
| `oshodi_core_lagos_world_v9.blend` | `35,465,322` | **UNTOUCHED** |
| `oshodi_core_lagos_world_v9_tarmac_r1.blend` | `36,510,570` | **UNTOUCHED** |
| `public/assets/world/oshodi_v9/` | unchanged | **UNTOUCHED** |
