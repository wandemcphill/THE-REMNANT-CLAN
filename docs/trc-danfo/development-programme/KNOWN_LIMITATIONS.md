# TRC Danfo — Known Limitations & External Dependencies

**Updated:** 2026-12-27 (Release Hardening Closure)

## 1. Performance on Low-End Integrated Graphics (Honest Status)

- **Target:** `30 FPS` minimum on supported baseline hardware, `45–60 FPS` on desktop GPUs.
- **Measured Result on Test Hardware (`Intel(R) Core(TM) i3-7020U @ 2.30 GHz`, `2C/4T`, `Intel(R) HD Graphics 620`, `1 GB` shared VRAM, `7.9 GB RAM`):**
  - Pre-batching (`a7af2e7`): `9.4–10.1 FPS` (`100–116.6 ms` p50, `783` draw calls, `944k` tris).
  - Post-batching (`785fa81`): `8.5 FPS` (`116.7 ms` p50, `223` draw calls, `490k` tris).
  - Post-closure (`eb42811` / `05882f3` with adaptive resolution scaling `0.72` + `SkinnedMesh` cull tightening + upgraded Phase 5 shopfronts/stalls/trees): **`10.3–11.5 avg FPS` (`83.4–99.5 ms` p50, `917×455`–`955×474` WebGL backing buffer, `111–116 MB` JS heap)**.
- **Root Cause Identified:** Profiling via `window.__danfoInspect()` showed **`simMs: 1.8 ms`** and **`renderMsEma: 18.8 ms`**, while wall-clock **`frameMsEma` was `86.9 ms`** — proving the HD 620 is hardware-bound on **`915,605` triangles + `176` `SkinnedMesh`es** inside the `other` scene group (Mixamo/UAL character skeletons and geometry inside range). Lowering pixel ratio alone (`0.72`) raised FPS ~`+35%` (`8.5 → 11.5 FPS`) but **cannot reach 30 FPS** until character skeletal meshes are swapped to GPU-instanced static/LOD proxies beyond `~20 m` and V9 building LOD geometry is further decimated.
- **Recommended Next Optimization:** Replace Mixamo/UAL multi-submesh `SkinnedMesh`es beyond `20 m` with a single-mesh low-poly instanced crowd LOD, and add an explicit `Ultra-Low` mobile preset disabling UAL skeletal actors completely.

## 2. Historical Evidence Discrepancy Preserved Intentionally

- `docs/visual-evidence/trc-danfo/batching-races-menus/verification_meta.json` records **`hostStartStatus: 500`** and **empty `finalRankings`** from an earlier pre-fix run caused by cross-user RLS participant upsert. That file has **not** been rewritten.
- Fresh post-hardening 3-account verification lives separately in `docs/visual-evidence/trc-danfo/release-hardening-closure/` (`hostStartStatus: 200`, `400/403/409/422` adversarial enforcement verified, `READ-ONLY SPECTATOR CAMERA` verified).

## 3. Multiplayer & Spectator Notes

- **Authoritative Write Path:** Direct `authenticated` SQL `INSERT`/`UPDATE`/`DELETE` on `public.trc_danfo_races` and `public.trc_danfo_race_participants` are **completely revoked (`42501`)** by `20261402_trc_danfo_races_hardening.sql`. All mutations run server-side via `service_role` in `/api/danfo/races` after `supabase.auth.getUser()`.
- **Visual vs Telemetry Spectator:** `SpectatorPanel.tsx` honestly switches between **`READ-ONLY SPECTATOR CAMERA`** (when live `posX/posZ/heading` coordinates are present and the 3D chase camera locks behind the remote racer) and **`LIVE TELEMETRY VIEWER`** (when coordinates are absent). Real remote video streaming is not used; it renders the watched player's server-polled 3D vehicle pose in the spectator's local WebGL scene.
- **Polling Cadence & Minor HUD Overlap:** Race room and spectator updates poll every `2.0–2.5 s` (no WebSocket binary frame stream yet). On `1280×720` viewports embedded beneath the TRC top navbar, the compact `ROOM` live-race overlay currently clips slightly across the upper-right `Parts [U]` / `Auto Shop [G]` toolbar buttons — queued for a CSS layout nudge in the next polish pass.
- **Transient Network Result in Final Run:** During `finish_closure_journey.mjs`, Player A finished cleanly (`#1`, `0m`, `finished: true`, 25 paced ticks). Player B hit a single transient `TypeError: fetch failed` on tick 7 to `eu-west-1` Supabase, so the raw recorded `finalStatus` is `"racing"` (not `"completed"`), and `DELETE` correctly returned **`409`** refusing mid-race removal. Earlier unit tests (`multiplayerRace.test.ts`, `raceSecurityAdversarial.test.ts`) and API run `AH7TXC` verified `completed` state transitions when both humans reach `0m`.

## 4. External API Keys & Partnerships (Non-Blocking)

| Integration | Status | Required Action | Current Behaviour |
|---|---|---|---|
| TomTom Traffic Flow API | `KEY_REQUIRED` | Set `TOMTOM_API_KEY` server-side | Honest `SIMULATED` diurnal Lagos traffic via `/api/danfo/conditions` |
| OpenWeather Current Weather | `KEY_REQUIRED` | Set `OPENWEATHER_API_KEY` server-side | Honest `SIMULATED` seasonal Lagos weather |
| Mapbox Vector/Matrix | `KEY_REQUIRED` | Set `NEXT_PUBLIC_MAPBOX_TOKEN` | Custom SVG + Three.js EPSG:32631 maps operate offline |
| Waze for Cities | `PARTNERSHIP_REQUIRED` | Municipal data-sharing approval | Not connected |
| Google Maps Platform | `RESTRICTED_TOS` | Excluded for ToS compliance | Not blended into custom 3D world |

## 5. Geography & Pre-Existing Dirty Working Tree

- Expanded real OSM road coverage remains **`±1,000 m` (`4.0 km²`, `482` segments, `67.38 km` measured EPSG:32631)**. Outer corridors remain on the calibrated macro schematic.
- Pre-existing unrelated dirty working-tree files (`oshodi_v5/`, `oshodi_v6/`, `DanfoGameClient.tsx`, `TRCPlatformBridge.ts`, `worldClock.ts`, `gameData.ts`, `autoPartsService.ts`, `maintenanceService.ts`, `productionBridge.ts`, `realtimeSync.ts`, `src/app/api/danfo/ads/`, `src/app/api/danfo/sessions/`, `20261393_trc_danfo_multiplayer_and_ads.sql`, and unrelated `trc-boxing` changes) remain strictly untouched and unstaged.
