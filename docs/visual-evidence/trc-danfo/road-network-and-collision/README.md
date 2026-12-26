# TRC Danfo — Road Network & Physical Navigation Completion

**Branch:** `feat/danfo-playable-release-1`  
**Protected World Baseline:** `oshodi_core_lagos_world_v9.blend` (unchanged; no V10, no Blender rebuild)  
**Source Geodata:** `oshodi_core_road_graph_v3.json` (`EPSG:32631`, local origin `[538848.912, 724818.808]`)

## Key Fixes & Additions

1. **Enriched Real EPSG:32631 Lane Network (`public/assets/world/oshodi_v9/oshodi_v9_lanes.json`, `99.2 KB`)**
   - `152` road segments with individual `laneCentresM`, lane widths, road boundaries, travel directions (`oneWay`), elevation (`elevationY`), flyover/underpass flags (`isFlyover`, `isUnderpass`), divided-highway medians (`hasMedian`), and sidewalk widths (`sidewalkWidthM`).
   - `69` topological junctions (`connectedEdges`, `connectedTo`/`connectedFrom`) for real turning transitions.
   - `69` mapped pedestrian zebra crossings and `152` sidewalk walkable zone definitions.

2. **Lane Navigation, Median Rules & Sidewalk Safety (`laneNetwork.ts`)**
   - Added `findNextConnectedLaneSegment()` for true junction turn transitions.
   - Added `enforceMedianCrossingRule()` blocking illegal mid-block crossing on divided highways.
   - Added `clampPedestrianToSidewalk()` keeping waiting commuters on pavements outside active vehicle lanes (allowing passage inside mapped zebra crossings).

3. **Per-Lane AI Traffic Migration (`trafficAndPedestrians.ts`)**
   - Added `attachLaneNetwork()` called automatically when `/assets/world/oshodi_v9/oshodi_v9_lanes.json` loads.
   - Migrates Oshodi AI vehicles onto real mapped right-hand lane segments with junction turn transitions, safe following distance behind the player, and pedestrian yield stops.

4. **Calibrated Lagos Geographic Distances & ETAs (`roadGraph.ts`)**
   - Replaced the compressed `lengthM * 4.5` factor (which produced `~0.5 km · 1 min` routes) with calibrated `realDistanceKm` values per road edge (e.g. Ojota → Maryland `3.2 km`, Maryland → Fadeyi `4.5 km`, Ikorodu Rd → Yaba `3.4 km`, Shomolu shortcut `5.1 km`, Third Mainland Bridge `11.8 km`, Carter Bridge `5.6 km`).
   - Both `computeRoutePlan()` and `computeAlternativeRoutes()` now display realistic Lagos distances and ETAs (e.g. `18 min · 11.1 km` fastest vs `14 min · 8.3 km` shortest).

5. **Honest Road Challenge & Traffic Labeling (`roadChallengeService.ts`, `InteractiveLagosMapModal.tsx`)**
   - Added `opponentKind: 'simulated_ai' | 'live_player'` and `syncLiveOpponentProgress()` for server-authoritative multiplayer updates.
   - Fallback AI rivals are explicitly badged **`SIMULATED AI`** (never disguised as live players).
   - Traffic feed continues to display **`SIMULATED TRAFFIC`**.

## Verification Results

- **Vitest:** **`45 / 45` passed** (`16/16` in `roadLanesAndCollision.test.ts`, `8/8` in `v5Integration.test.ts`, `16/16` in `core.test.ts`, `5/5` in `dualModeAndConditions.test.ts`).
- **TypeScript (`npm run lint`):** **`0` errors**.
- **Production Build (`npm run build`):** **`225 / 225` routes compiled**.
- **Live Authenticated Edge Verification (`http://localhost:3005/danfo`, `1280×720`):**
  - Reused `danfo_qa_v9@members.theremnantclan.local` (**zero** wallet/balance/ledger mutations).
  - `/assets/world/oshodi_v9/oshodi_v9_lanes.json`: **HTTP `200`**, `version: "v9_full"`, `152` segments, `69` junctions, `69` crossings.
  - **Console errors:** `0`.

## Screenshots

| File | Description |
|---|---|
| `01_lane_positioning_danfo.png` | Full-size Yellow Danfo aligned in the right-hand lane on the Oshodi approach |
| `02_keke_navigation.png` | Keke Napep aligned cleanly on the same carriageway |
| `03_interactive_map_calibrated_routes.png` | Interactive Lagos Map showing calibrated `11.1 km / 18 min` & `8.3 km / 14 min` routes + `SIMULATED TRAFFIC` badge + defect markers |
| `04_road_challenge_simulated_ai_badge.png` | Active Road Challenge showing explicit `SIMULATED AI` badge, `7.6 km / 42 min` player vs `3.4 km / 6 min` AI rival |
| `05_auto_drive_lane_following.png` | AUTO-DRIVE engaged (`42 km/h` target, `6 km/h` `GEAR 1` accelerating smoothly) |
| `06_aerial_oshodi_network.png` | Aerial Oshodi Interchange showing Terminals 1–3, market plaza, compounds & road network |

## Honest Remaining Notes

- The far-south visual dark asphalt strip in the protected `oshodi_core_lagos_world_v9.blend` ground mesh remains slightly west of the real `EPSG:32631` `Apapa-Oworonshoki Expressway` centerline because rebuilding Blender was explicitly out of scope.
- External live Lagos traffic feeds remain unconfigured; the app continues to honestly label traffic data as **`SIMULATED`**.
