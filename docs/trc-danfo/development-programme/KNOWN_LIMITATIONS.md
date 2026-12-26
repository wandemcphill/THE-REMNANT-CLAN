# TRC Danfo — Known Limitations & External Dependencies

## 1. External API Keys & Partnerships (Not Blocking Core Gameplay)

| Integration | Status | Required Action | Current Behaviour |
|---|---|---|---|
| TomTom Traffic Flow API | `KEY_REQUIRED` | Set `TOMTOM_API_KEY` server-side in deployment env | Honest `SIMULATED` diurnal Lagos traffic via `/api/danfo/conditions` |
| OpenWeather Current Weather | `KEY_REQUIRED` | Set `OPENWEATHER_API_KEY` server-side | Honest `SIMULATED` seasonal Lagos weather; live adapter activates automatically when key is set |
| Mapbox Vector/Matrix | `KEY_REQUIRED` | Set `NEXT_PUBLIC_MAPBOX_TOKEN` | Custom SVG + Three.js EPSG:32631 maps operate offline with zero token dependency |
| Waze for Cities | `PARTNERSHIP_REQUIRED` | Municipal data-sharing approval | Not connected (no self-serve key) |
| Google Maps Platform | `RESTRICTED_TOS` | Do not blend into custom 3D maps | Excluded intentionally for ToS compliance |

## 2. Database & Multiplayer Persistence

- **`/api/danfo/races` Persistence:** Currently uses an authoritative in-process server memory store (`persistenceMode: 'server_memory'`). Multi-instance serverless deployments require applying a dedicated durable Supabase migration (`trc_danfo_races` + participants table) before scaling horizontally.
- **Uncommitted Existing Migration:** `supabase/migrations/20261393_trc_danfo_multiplayer_and_ads.sql` remains untouched/unapplied in this branch; `/api/danfo/sessions` and `/api/danfo/ads` gracefully degrade when those tables are absent.
- **Live Two-Account Browser Race Demo:** The `/api/danfo/races` endpoint and `multiplayerRaceService.ts` reducer were verified via authenticated API tests and unit tests (`create`, `join`, `start`, `progress`, `disconnect`, `reconnect`, `ranking`, `SIMULATED AI` flagging), but simultaneous dual-browser human gameplay awaits a second QA test session + durable race table.

## 3. Geography & Visual Scope

- **Expanded Corridor Coverage:** Real OSM road expansion currently covers **`±1,000 m` (`4.0 km²`, 482 segments, `67.38 km` measured EPSG:32631)**. Outer Lagos corridors (Ikeja Alausa far north, Lekki, Island proper beyond the macro bridge graph) remain part of the calibrated macro schematic rather than dense 3D OSM street tiles.
- **Roundabout Geometry:** Zero ways inside the `±1,000 m` crop carried `junction=roundabout` in the prepared `roads.geojson`; roundabout handling is supported in `build-oshodi-ikeja-road-network.mjs` when expanding to larger crops containing tagged roundabouts.
- **Pre-Existing Unrelated Dirty Working Tree Files:** Left strictly untouched and unstaged (`oshodi_v5/`, `oshodi_v6/`, pre-existing uncommitted diffs in `DanfoGameClient.tsx`, `TRCPlatformBridge.ts`, `worldClock.ts`, `gameData.ts`, `autoPartsService.ts`, `maintenanceService.ts`, `productionBridge.ts`, `realtimeSync.ts`, `20261393_trc_danfo_multiplayer_and_ads.sql`, `src/app/api/danfo/ads/`, `src/app/api/danfo/sessions/`).

## 4. Performance Observations

- Live headless-free Edge WebGL testing on the local integrated GPU (`1280×720`) measured **`10.1 avg FPS` (`100 ms` p50, `114 MB` JS heap)** with **all 482 segments + full urban environment + hero GLBs loaded** (`783` total draw calls including V9 tile meshes & rigged characters, `944k` rendered tris).
- **Mitigation Applied:** `isInDetailRadius = 560 m` trims off-fog peripheral kiosks/stalls/compound walls and uses lower-poly `OctahedronGeometry` tree canopies; full 30–60 FPS on mid-range/desktop GPUs requires further V9 tile/hero GLB draw-call batching and optional lower-detail mode defaults for integrated laptops/mobile WebGL.
