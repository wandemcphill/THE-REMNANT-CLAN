# TRC Danfo — Final Post-Fix Road Navigation Acceptance

**Branch:** `feat/danfo-playable-release-1`  
**Base Commit:** `5202defbe79bbf0a8ada64179e65382d20c6afff`  
**Protected World Baseline:** `oshodi_core_lagos_world_v9.blend` (unchanged; no V10 created, no Blender rebuild)

---

## Summary of Post-Fix Corrections (Issues 1–6)

1. **Preserved Actual Projected AI Lane Position (`laneNetwork.ts`, `trafficAndPedestrians.ts`)**
   - `projectOntoLaneNetwork()` now returns exact `pointIndex` and `segmentT` along the matched polyline sub-segment.
   - `assignAgentToMappedLane()` preserves each AI vehicle's actual projected `(pointIndex, segmentT)` along its selected road segment instead of resetting every vehicle to point zero (`lanePointIdx = 0`) with arbitrary modulo progress (`(idx * 0.19) % 0.75`).
   - Initial AI vehicles are placed along their road edges at construction instead of `(0, 0, 0)`, so projection reflects real world road positions.

2. **Spawn Clearance Guaranteed From Actual Final Assigned Position (`>= 24 m`) (`trafficAndPedestrians.ts`, `LagosEngineController.ts`)**
   - `assignAgentToMappedLane()` evaluates the vehicle's **actual final assigned world pose** via `evaluateMappedLanePose()` (including right-hand lane offset) before checking `Math.hypot(x - spawnX, z - spawnZ) >= 24`, rather than only inspecting `segment.points[0]`.
   - `ensureSpawnClearance()` also enforces `>= 24 m` clearance whenever `placeVehicle()` or `teleportToNode()` restores or moves the player (e.g. cloud career restore on **Continue Career**).
   - Automated tests verify both a synthetic interior-crossing trap (where `points[0]` is `50 m` away while the road interior passes through `(2, 172)`) and all initial AI classes (`danfo`, `korope`, `keke`, `bus`, `sedan`, `okada`, `bicycle`, `truck`, `suv`, `sports`) + all 4 player classes (`keke_napep`, `white_korope`, `yellow_danfo`, `lagos_transit`) with swept collision checks.

3. **Separated Mapped-Lane AI Progress & Direction From Legacy `roadGraph` (`laneNetwork.ts`, `trafficAndPedestrians.ts`)**
   - `TrafficAgent` now maintains isolated mapped-lane fields (`laneSegId`, `lanePointIdx`, `laneT`, `laneDirection`, `laneOffsetM`, `laneSpeedMps`).
   - Inside `tick()`, mapped-lane vehicles run `stepMappedLaneTrafficAgent()` **first** and immediately `continue`, so legacy `roadGraph` progress (`edgeIndex`, `direction`, `t`, `pickNextEdge()`) never executes, never flips direction, and never interferes with mapped junction transitions.
   - `resolveMappedJunctionTransition()` respects travel direction (`+1` exits `toNode -> connectedTo`; `-1` exits `fromNode -> connectedFrom`), matches entry endpoint on bidirectional roads, and prevents entering one-way segments backwards.
   - Both Auto-Drive (`LagosEngineController.ts`) and mapped AI (`stepMappedLaneTrafficAgent()`) now evaluate lateral lane-corridor overlap when checking vehicles ahead, preventing opposite-lane oncoming traffic from deadlocking each other while maintaining safe same-lane following distances.

4. **Actual `mustStop` Braking Integration in BOTH Driving Modes + Moving Pedestrians & Other Human Actors (`collisionSystem.ts`, `trafficAndPedestrians.ts`, `LagosEngineController.ts`)**
   - `getActiveHumanActors()` exposes all non-seated bus-stop passengers (with walking velocity when `walking_to_door`), moving alighting/charter `transientWalkers` (`vx`, `vz`), and `roadsideNpcs` (Agbero / LASTMA officials); `LagosEngineController` also appends nearby workshop mechanics and Ojota market traders.
   - `evaluatePedestrianHazard()` projects moving actors over short look-ahead horizons (`0s .. 1.05s`) so pedestrians walking laterally into the carriageway trigger `mustSlow` / `mustStop` before contact.
   - `computeDrivingSafetyControls()` integrates `mustStop` identically across **Auto-Drive** and **Self-Drive** (overriding full throttle, braking to `0 m/s`, and transitioning to handbrake-only hold below `1.2 m/s` so `stepVehiclePhysics()` never shifts into reverse).
   - Multi-tick physics integration tests verify full stops without reversing in both driving modes for stationary passengers, laterally crossing pedestrians, oblique alighting walkers, and roadside NPCs.

5. **Calibrated Route-Selection Proof & Measured vs Estimated Distance Provenance (`roadGraph.ts`)**
   - Automated tests prove that calibrated `realDistanceKm` genuinely governs both **shortest** and **fastest** Dijkstra paths:
     - On `maryland_jct → oyingbo_hub`, compressed world units are shorter via Ikorodu (`277.9` vs `316.5` via Yaba), whereas calibrated distances (`7.9 km` via Shomolu/Yaba vs `9.9 km` via Ikorodu) select `maryland_jct → yaba_sabo → oyingbo_hub` for both `shortest` and `fastest`.
     - On `maryland_jct → tmb_north_approach` (Korope), compressed world units favor Ikorodu (`266.8` vs `268.3` via Anthony), whereas calibrated distances (`7.5 km` vs `8.3 km`) select `maryland_jct → anthony_jct → tmb_north_approach`.
     - A controlled A/B counterfactual test keeping identical world node coordinates and mutating only `realDistanceKm` flips `shortest`, `fastest`, and `computeRoutePlan()` simultaneously.

   **Distance Provenance (Measured vs Estimates):**

   | Dataset / Scope | Basis | Details |
   |---|---|---|
   | **Oshodi V9 Local Road & Lane Network** (`public/assets/world/oshodi_v9/oshodi_v9_lanes.json`, 152 segments, 69 junctions/crossings) | **Measured (`EPSG:32631` geodata)** | Exported directly from `oshodi_core_road_graph_v3.json` in metric UTM Zone 31N local coordinates (origin `[538848.912, 724818.808]`). Polyline segment lengths, carriageway widths (`widthM`), lane counts, and projected offsets are directly measured from the geospatial graph. |
   | **Third Mainland Bridge macro edges** (`edge_tmb_north_mid` 5.9 km + `edge_tmb_mid_south` 5.9 km = `11.8 km`) | **Published bridge length split estimate** | Total `11.8 km` matches the published civil bridge span, evenly split across two graph corridor edges (`LAGOS_ROAD_DISTANCE_PROVENANCE`). |
   | **Remaining 14 macro Lagos corridor edges** (`LAGOS_ROAD_EDGES` in `roadGraph.ts`: Ojota `3.2 km`, Anthony `2.6 km`, Maryland–Fadeyi `4.5 km`, Herbert Macaulay `3.4 km`, Shomolu `5.1 km`, Jibowu–Oyingbo `5.4 km`, Murtala Muhammed `2.8 km`, Oworonshoki `4.9 km`, Adekunle `3.8 km`, Carter corridor `2.8 + 2.8 = 5.6 km`, Marina Ring `3.1 km`, Ahmadu Bello `3.8 km`, Broad St–VI `4.2 km`) | **Calibrated corridor estimates** | Representative urban driving corridor estimates (not measured from a full city-wide `EPSG:32631` polyline export; e.g. Carter Bridge's `5.6 km` models the full Oyingbo–Iddo–Idumota–Marina corridor rather than the ~1.5 km bridge deck alone). |

6. **360-Metre Enforcement Boundary Documentation & Edge-Transition Tests (`laneNetwork.ts`, `LagosEngineController.ts`)**
   - `OSHODI_LANE_ENFORCEMENT_BOUNDARY_M = 360` defines the active local square `|x| <= 360 && |z| <= 360` (centered on the Oshodi V9 `EPSG:32631` extract).
   - **Inside `±360 m`:** `enforceMappedLaneRulesAtPosition()` enforces divided-highway median rules, carriageway boundary clamping, and Nigeria right-hand / one-way rules against the 152 measured V9 segments (36 of which cross the `±360 m` edge, including `Apapa-Oworonshoki Expressway` at `x = ±360` and `Agege Motor Road` at `z = ±360`).
   - **Outside `±360 m`:** mapped Oshodi lane clamping disengages cleanly (`enforcementActive: false`, `speedFactor: 1`, zero coordinate snap-back) so macro Lagos corridors (e.g. Marina/CMS & Victoria Island at `z = 355..435`, within `vehiclePhysics.ts` world bounds `x ∈ [-210, 235], z ∈ [-245, 485]`) remain seamlessly traversable.
   - Automated tests validate `359.0 → 360.0 → 361.0` transitions both on-road (`edge_00007`, continuous zero-jump transition) and off-road (`(359, -250)` clamped inside vs `(361, -250)` cleanly disengaged outside).

---

## Mandatory Final Verification Results (All Run After Final Code Edits)

| Check | Result |
|---|---|
| **Full Repository Vitest Suite (`npm test`)** | **`272 passed \| 1 skipped (273 files)`**, **`1845 passed \| 15 skipped (1860 tests)`** (`0` failures; `trc-danfo`: **`53 / 53`** passed, `roadLanesAndCollision.test.ts`: **`24 / 24`** passed) |
| **TypeScript (`npm run lint` / `tsc --noEmit`)** | **`0` errors** |
| **Fresh Production Build (`npm run build`)** | **`225 / 225` routes compiled**, TypeScript verified cleanly |
| **Authenticated Live Game (`http://localhost:3005/danfo`)** | Reused `danfo_qa_v9@members.theremnantclan.local` via SSR session cookie; `GET /api/danfo/wallet` before = `0`, after = `0` (**`walletMutated: false`**, zero financial/ledger mutations) |
| **V9 Assets & Runtime Console** | `oshodi_v9_lanes.json`: **HTTP `200`** (`152` segments), `oshodi_core_base_v9.glb`: **HTTP `200`**, **`0` console errors** |

---

## Post-Fix Gameplay Movement & Spawn Clearance Evidence

Measured on Microsoft Edge (`1280×720`, real hardware WebGL) against the fresh production build (`verification_meta.json`):

| Vehicle | Spawn AI Clearance at Attach | Sequential Speed (`t=0s → t=3.5s → t=7.0s`) | Continuous Displacement | Engine Wear Delta | Driving Collisions |
|---|---:|---|---:|---:|---:|
| **Yellow Danfo** | **`25.65 m`** (`>= 24 m`) | `21.5 → 21.5 → 37.8 km/h` (`GEAR 1 → 2 → 3`, oncoming Danfo passes cleanly in left lane) | **`61.64 m`** | **`+0%`** (`36% → 36%`; `engineHealth 64.24 → 64.12` normal distance wear) | **`0`** |
| **Keke Napep** | **`107.92 m`** (`>= 24 m` at `(40.81, -185.43)`) | `7.0 → 32.0 → 32.3 km/h` | **`17.77 m`** (3.5s) / **`45.75 m`** (7s) | **`+0%`** (`36% → 36%`; `engineHealth 64.14 → 64.05`) | **`0` stationary, `0` driving** |

### Keke Restore Collision Diagnostic at `(40.81, -185.43)` (Post-`9eaf518`)

- **Root Cause Identified:** Two interacting mechanisms caused the 8 stationary collision ticks in the `9eaf518` capture:
  1. **Dynamic AI close-range blind spot (`trafficAndPedestrians.ts`):** `stepMappedLaneTrafficAgent()` only stopped behind the player when `pFwd > 2.0` with gentle deceleration (`3.2 * dt`). Once an approaching same-lane AI vehicle (`ai_veh_0`, `kind: 'vehicle'`) entered `pFwd <= 2.0 m`, `pFwd > 2.0` became `false` and the AI accelerated through the stationary player for 8 consecutive ticks (at `playerSpeedMps = 0`, hence zero impact wear) before emerging `14.76 m` ahead at `(47.0, -172.0)`.
  2. **Clearance measured before road-clamping (`LagosEngineController.ts`):** When restoring from an off-road saved coordinate (e.g. `(3.4, -174)`), `placeVehicle()` ran `ensureSpawnClearance()` at the raw off-road coordinate (`38.23 m` from `ai_veh_0` on `edge_01749`) before `clampVehicleToRoadBoundary()` snapped the player onto `edge_01749` on tick 1. Static world AABBs (`computeSyntheticWorldObstacles()`) were verified clear at `(40.81, -185.43)` (nearest `glb_house_1_kanal_villa` is `9.503 m` away).
- **Fixes Applied (zero collision suppression):**
  - `placeVehicle()`, `teleportToNode()`, and `initRealLaneNetwork()` now clamp restored positions to the mapped carriageway **before** enforcing `>= 24 m` AI clearance and record every stage in `clearanceTimeline` (`lane_attach` vs `place_vehicle` vs live traffic movement).
  - `stepMappedLaneTrafficAgent()` now covers the full forward bumper zone (`pFwd > -0.5 && pLat < 2.3`) with emergency close-range braking (`decelRate = 18.0`), preventing AI vehicles from ever passing through a stationary player.
  - Added regression test in `roadLanesAndCollision.test.ts` (`25/25`) using `(40.81, -185.43)` and `computeSyntheticWorldObstacles()` (88 real AABBs) + `oshodi_v9_lanes.json`, plus explicit proof that real overlaps remain reported.
- **Post-Fix Live Production Verification (`(40.81, -185.43)` & off-road `(3.4, -174)`):**
  - `lane_attach` at `(2, 172)`: `88.15 m → 83.30 m` (`ai_veh_8`).
  - `place_vehicle` at `(40.81, -185.43)`: `3.78 m → 107.92 m` (`ai_veh_1`), **`0` stationary collisions** over 4.0 s (`minAiDistM: 101.96 → 76.25 m` as traffic moved legally), **`0` driving collisions** over 7.0 s (`+45.75 m`, `32.3 km/h`), **`+0%` wear**.
  - Off-road restore `(3.4, -174)` clamped to `(39.6, -188.11)` before clearance (`12.35 m → 121.19 m`), **`0` stationary collisions**.

---

## Evidence Files

- `contact_sheet.png` — Final post-fix 3×2 contact sheet (Yellow Danfo `t=0s / 3.5s / 7.0s` including live oncoming pass, Keke Napep `t=0s / 3.5s`, unobstructed aerial Oshodi V9 AI lanes)
- `before_after_spawn_and_movement.png` — Side-by-side **BEFORE** (`5202defb`: AI Keke overlapping spawn, stuck `0 km/h`, wear `0% → 22%`) vs **AFTER** (post-fix fresh build: `25.65 m` spawn clearance, `37.8 km/h`, `+0%` wear delta, `0` hits)
- `before_after_routing.png` — Side-by-side **BEFORE** (`1 min · 0.5 km`) vs **AFTER** (`14 min · 8.3 km` calibrated + `SIMULATED AI` badge)
- `01_danfo_moving_t0.png` .. `07_aerial_oshodi_ai_lanes.png` — Raw full-resolution `1280×720` post-fix frames
- `verification_meta.json` — Raw telemetry, wallet-immutability proof, spawn clearances, speeds, displacements, and console error counts
