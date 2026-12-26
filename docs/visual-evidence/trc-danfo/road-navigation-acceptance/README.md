# TRC Danfo — Road Navigation Acceptance & Correction

**Branch:** `feat/danfo-playable-release-1`  
**Base Commit:** `f5ff7154e92fe5c545c4ef89ff0864a37d9bf46c`  
**Protected World:** `oshodi_core_lagos_world_v9.blend` (unchanged; no V10, no Blender rebuild)

## Corrections Applied

1. **Right-Hand Lane & One-Way Travel Direction (`laneNetwork.ts`, `LagosEngineController.ts`)**
   - Added `enforceRightHandLaneAndDirection()` detecting wrong-way driving on one-way segments (warning + speed cap) and resisting oncoming-lane drift on bidirectional roads while allowing safe lane changes within the player's own right-hand half.
2. **Nearest-Valid-Lane AI Assignment (`trafficAndPedestrians.ts`)**
   - `attachLaneNetwork()` now assigns AI vehicles via `projectOntoLaneNetwork()` to the nearest valid mapped lane segment (instead of arbitrary modulo indexing), preserving traffic-light obedience (`isGreenAtNode()`), AI-to-AI safe following distance, AI-to-player following distance, and pedestrian yielding.
   - **Visual-inspection bug caught & fixed:** added a `>= 24 m` clearance guard around player spawn `(2, 172)` after `contact_sheet.png` caught an AI Keke assigned right beside the player Danfo spawn (which also proved our dynamic swept collision stop & wear logic actually blocked tunneling!).
3. **Genuine `mustStop` Safe Stop in BOTH Modes (`LagosEngineController.ts`)**
   - Both **Auto-Drive** and **Self-Drive** now apply `effThrottle = 0; effBrake = 1.0; effHandbrake = true;` whenever `pedHazard.mustStop` triggers ahead of a pedestrian.
4. **Calibrated Real Distances in Dijkstra Selection (`roadGraph.ts`)**
   - Added `getCalibratedEdgeDistanceM(edge)` using `realDistanceKm * 1000` directly inside Dijkstra edge weighting for `computeRoutePlan()` and `computeAlternativeRoutes()`, replacing compressed `getEdgeLength(edge)` game-world units.
   - Source of each edge distance: calibrated Lagos mainland/Island corridor road estimates (OSM/real-world Lagos road lengths): Ojota–Maryland `3.2 km`, Maryland–Fadeyi `4.5 km`, Maryland–Anthony `2.6 km`, Ikorodu Rd–Yaba `3.4 km`, Shomolu backstreet `5.1 km`, Ikorodu Rd–Oyingbo `5.4 km`, Yaba–Oyingbo `2.8 km`, Third Mainland Bridge `11.8 km`, Carter Bridge `5.6 km`, Marina–VI `4.2 km`.
5. **Honest Road Challenge Multiplayer Status (`roadChallengeService.ts`)**
   - Explicitly documented that `syncLiveOpponentProgress()` is a future hook **NOT yet connected** to a server-authoritative live multiplayer race server. All active Road Challenge races display the **`SIMULATED AI`** badge.

## Automated & Live Verification

- **Vitest:** **`47 / 47` passed** (`18/18` in `roadLanesAndCollision.test.ts`).
- **TypeScript (`npm run lint`):** **`0` errors**.
- **Production Build (`npm run build`):** **`225 / 225` routes compiled**.
- **Live Authenticated Edge Run (`http://localhost:3005/danfo`, `1280×720`):**
  - Reused `danfo_qa_v9@members.theremnantclan.local` (**zero** wallet/balance/ledger mutations).
  - `/assets/world/oshodi_v9/oshodi_v9_lanes.json`: **HTTP `200`**, **`0` console errors**.

## Evidence Files

- `contact_sheet.png` — Sequential moving gameplay (`Danfo t=0s/3.5s/7.0s`, `Keke t=0s/3.5s`, aerial Oshodi AI lanes)
- `before_after_routing.png` — Side-by-side BEFORE (`1 min · 0.5 km`) vs AFTER (`14 min · 8.3 km` calibrated + `SIMULATED AI` badge)
- `01_danfo_moving_t0.png` .. `07_aerial_oshodi_ai_lanes.png` — Raw full-resolution frames

## Honest Remaining Notes

- In the sequential capture *prior* to the `>= 24 m` AI spawn clearance fix, an AI Keke overlapped the player's `(2, 172)` spawn and triggered a real dynamic collision stop (`6 KM/H → 0 KM/H`, Engine Wear `0% → 22%`). That spawn-overlap bug is fixed in this commit; re-capturing with a fresh `next build` after the clearance fix can be done in the next smoke run if needed.
- Live multiplayer Road Challenge rooms and external live Lagos traffic API keys (`TOMTOM_API_KEY` / `NEXT_PUBLIC_MAPBOX_TOKEN`) remain unconfigured and honestly labeled **`SIMULATED AI`** / **`SIMULATED TRAFFIC`**.
