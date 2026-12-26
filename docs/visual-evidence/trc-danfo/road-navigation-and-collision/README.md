# TRC Danfo — Road Lanes, Vehicle Navigation & Collision System

**Branch:** `feat/danfo-playable-release-1`  
**Protected World Baseline:** `oshodi_core_lagos_world_v9.blend` (unchanged; no V10 created)  
**Coordinate Reference System:** `EPSG:32631` (local origin `[538848.912, 724818.808]`)  
**Source Geodata:** `oshodi_core_road_graph_v3.json` → exported to `public/assets/world/oshodi_v9/oshodi_v9_lanes.json` (`152` segments, `34.3 KB`)

## What Was Built

1. **Real Mapped Road-and-Lane Network (`laneNetwork.ts`)**
   - `public/assets/world/oshodi_v9/oshodi_v9_lanes.json` contains `152` real `EPSG:32631` road segments across the playable Oshodi corridor (`±360 m`), including `Agege Motor Road`, `Apapa-Oworonshoki Expressway`, `Oshodi Road`, `Town Planning Way`, `BRT Lane`, `Brown Street`, `Boladale Street`, and service/residential roads.
   - `projectOntoLaneNetwork()`, `getRightHandLaneOffset()`, and `clampVehicleToRoadBoundary()` enforce Nigeria's right-hand driving convention and gently clamp vehicles strictly inside valid drivable carriageway boundaries (preventing pavement, compound, or pedestrian market-aisle driving).

2. **Swept Continuous Collision & Pedestrian Safety (`collisionSystem.ts`)**
   - Dual front/rear disc vehicle-body collision shapes sized to each vehicle class (`VEHICLE_SPECS[classId].dimensions`).
   - Sub-stepped continuous swept collision checks (`resolveSweptVehicleCollision()`) prevent high-speed tunneling through buildings, walls, barriers, poles, stalls, trees, pedestrians, or other vehicles.
   - Forward swept braking corridor scan (`evaluatePedestrianHazard()`) detects pedestrians in front of the vehicle:
     - **Auto-Drive:** automatically slows down and performs a safe stop when a pedestrian enters the roadway.
     - **Self-Drive:** alerts via conductor warning and scrubs excessive speed while preserving manual control.

3. **Shared Engine Integration (`LagosEngineController.ts`)**
   - Both **Auto-Drive** and **Self-Drive** share the exact same lane network, swept collision checks, and pedestrian safety logic.
   - Non-fatal load of `/assets/world/oshodi_v9/oshodi_v9_lanes.json` on controller init.

## Automated Test Results (10/10 Scenarios Passing)

Command: `npx vitest run src/games/trc-danfo/tests/` → **40 / 40 tests passing** (`11/11` in `roadLanesAndCollision.test.ts`).

| # | Scenario | Status |
|---|---|---|
| 1 | Danfo driving along a straight road stays inside its right-hand lane | ✅ PASS |
| 2 | Keke navigating a junction projects cleanly onto the nearest mapped road | ✅ PASS |
| 3 | Vehicle approaching a pedestrian crossing slows down | ✅ PASS |
| 4 | Pedestrian stepping directly into the road triggers emergency stop | ✅ PASS |
| 5 | High-speed Danfo approaching a building wall cannot tunnel through (swept check) | ✅ PASS |
| 6 | Vehicle passing parked cars clears when separated and collides if too close | ✅ PASS |
| 7 | Two vehicles meeting at a junction detect dynamic collision and separate | ✅ PASS |
| 8 | Vehicle approaching a blocked road barrier stops before crossing | ✅ PASS |
| 9 | Vehicle attempting to drive onto a pavement is clamped inside road boundary | ✅ PASS |
| 10 | Oshodi Terminals 1–3 approaches all connect to valid mapped V9 roads | ✅ PASS |

- TypeScript (`npm run lint`): **0 errors**
- Production build (`npm run build`): **225 / 225 routes compiled**

## Live Authenticated Verification (`http://localhost:3005/danfo`)

- QA account reused: `danfo_qa_v9@members.theremnantclan.local` (**zero** wallet/balance/ledger mutations)
- Browser: Microsoft Edge (1280 × 720), real WebGL
- `/assets/world/oshodi_v9/oshodi_v9_lanes.json`: **HTTP `200`, `152` segments loaded**
- Console errors: **`0`**

## Screenshots

| File | Description |
|---|---|
| `01_straight_road_right_lane_danfo.png` | Full-size Yellow Danfo aligned in the right-hand lane on the Oshodi approach |
| `02_keke_junction_approach.png` | Keke Napep aligned cleanly on the junction approach carriageway |
| `03_auto_drive_lane_following.png` | AUTO-DRIVE engaged (`40 km/h` target, `6 km/h` `GEAR 1` accelerating cleanly down the road) |
| `04_cockpit_lane_view.png` | Unobstructed cockpit view looking down the mapped carriageway |
| `05_oshodi_aerial_road_network.png` | Aerial Oshodi Interchange showing Terminals 1–3, market plaza, compounds, and road network |

## Honest Remaining Limitations

- On the far south Oshodi approach (`z ≈ 172`), the rendered V9 ground mesh's dark asphalt strip sits slightly west of the player spawn's right-hand lane centerline while `oshodi_v9_lanes.json` follows the real `EPSG:32631` `Apapa-Oworonshoki Expressway` polyline. Aligning that visual ground ribbon is deferred because modifying `oshodi_core_lagos_world_v9.blend` is out of scope for this release.
- AI traffic vehicles continue to share the high-level `roadGraph.ts` splines while player collision checks dynamically include all nearby AI vehicles and pedestrians; full per-lane AI graph migration can be performed as a follow-up without changing the protected V9 world.
