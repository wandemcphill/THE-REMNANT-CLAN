# TRC Danfo — Known Limitations & External Dependencies

**Updated:** 2026-12-28 (Multiplayer Completion Reliability & Character LOD Closure)

## 1. Performance Target Status on Low-End Integrated Graphics (Honest Report)

- **Target:** `30 FPS` minimum on supported baseline hardware; `45–60 FPS` on suitable desktop GPUs.
- **Test Hardware Measured:** `Intel(R) Core(TM) i3-7020U @ 2.30 GHz` (`2C/4T`, 15W ULV), `Intel(R) HD Graphics 620` (`1 GB` shared VRAM), `7.9 GB RAM`. *(No discrete desktop GPU is attached to this local test machine, so desktop GPU 45–60 FPS could not be directly benchmarked here.)*
- **What Improved Significantly:**
  - Active `SkinnedMesh`es reduced **`176 → 0`** (-100%) on `Ultra-Low` and **`176 → 21`** (-88%) on `Low` / `Medium` / `High` via hysteresis distance-based Character LOD (`near_skinned` → `medium_rig` → 2-draw-call GPU `InstancedCrowdProxyPool`).
  - Scene draw calls reduced **`372 → 186–192`** (-50%) on `Ultra-Low` and **`205–231`** on `Low–High`.
  - Rendered triangles reduced **`915,605 → 573,909`** (-37%) on `Ultra-Low` (`631k–655k` on `Low–High`).
- **What Remains Below Target (Honest Verdict):**
  - Actual authenticated moving gameplay on this 2016 24-EU `Intel HD Graphics 620` still measures **`6.4–10.9 avg FPS` (`83.4–116.5 ms` p50)** across presets (`Ultra-Low: 6.4–9.5 FPS`, `Low: 9.6–10.2 FPS`, `Medium: 10.9 FPS`, `High: 10.7 FPS`), **short of the `30 FPS` target**.
  - **Root Cause Proven by Profiling:** Even with **`0` `SkinnedMesh`es**, **`186` draw calls**, and **`866×429` canvas**, the remaining **`~574,000` static triangles** (V9 tile buildings + `482`-segment OSM road/urban geometry rendered with PBR `MeshStandardMaterial` + `ACESFilmicToneMapping`) saturate the HD 620 vertex/fragment pipeline at ~`85–100 ms/frame`.
  - **Recommended Next Step for True 30 FPS on Low-End iGPU/Mobile:** Add a `MeshLambertMaterial` (non-PBR) shader path on `Ultra-Low`/`Low` + bake/decimate V9 tile building geometry (`574k → <150k` triangles) and disable `ACESFilmicToneMapping` on `Ultra-Low`.

### Update — After World-Rendering, Non-PBR Lambert & Crowd Transformation (`world-rendering-perf/`)

- **Measured on same `Intel HD Graphics 620` (`next start` production build, `225/225` routes):**
  - `Ultra-Low`: **`6.4 FPS` → `14.1 avg FPS` moving at `40.3 km/h` (`761×376`, `485,247 tris`, `0 SkinnedMeshes`, `66` crowd proxies)** and **`20.3 avg FPS` (`p50: 38.6 ms`, `renderMsEma: 13.1 ms`)** at `652×322` (`+2.2×` to `+3.2×` gain).
  - `Low`: **`10.9–12.3 FPS` (`501,997 tris`, `0 SkinnedMeshes`, `76–79` crowd proxies)**.
  - `Medium`: **`10.1–11.1 FPS` (`550,295 tris`, `21 SkinnedMeshes`, `100–110` crowd proxies)**.
  - `High`: **`7.2–9.9 FPS` (`729,377 tris`, `42 SkinnedMeshes`, `128–139` crowd proxies)**.
- **30 FPS Verdict:** Still **honestly below `30 FPS`** on this 2016 `Intel HD Graphics 620` iGPU.
- **Exact Proven Remaining Bottlenecks (`bucketTriangles` on `ultra_low`):**
  1. `road` (`LagosRealTarmacRoadNetwork`): **`221,614` tris (45.7%)** — all 152 segments merged globally with zero spatial chunk culling.
  2. `tileBase` (`oshodi_core_base_v9.glb`): **`106,503` tris (22.0%)** — single static batch.
  3. `urban` (`LagosUrbanEnvironment`, `580 m` radius): **`89,204` tris (18.4%)** — trimmed from `144,264` tris.
- **Next Highest-ROI Step to Cross 30 FPS:** Spatially chunk `LagosRealTarmacRoadNetwork` into ~200 m frustum-culled cells (`221k → ~45k` visible tris) and export a separately versioned decimated `oshodi_core_base_lod1.glb`.
- **Minor Note on `02_keke_moving_market_crowd.png` & `v5Integration.test.ts`:**
  - `src/games/trc-danfo/tests/v5Integration.test.ts` checks untracked local `oshodi_v5/` & `oshodi_v6/` folders present only in the main checkout, so it fails (`2/8` assertions) inside a clean git worktree.
  - Pre-existing unrelated `src/lib/property-tycoon/schema-contract.test.ts` failed `1` assertion in the full repo Vitest run (untouched).

## 2. Historical Evidence Preserved Untouched

- `docs/visual-evidence/trc-danfo/batching-races-menus/verification_meta.json` (`hostStartStatus: 500`, empty rankings) and `docs/visual-evidence/trc-danfo/release-hardening-closure/verification_meta.json` (Player B tick-7 `fetch failed` leaving `finalStatus: "racing"`) are both preserved untouched as honest historical checkpoints.
- Full 3-account completion evidence lives separately in `docs/visual-evidence/trc-danfo/reliability-and-perf-closure/` (`AH7TEJ`: both humans finished, `persistedDbStatus: "completed"`, `#1 Danfo QA Rival`, `#2 Tunde QA`, `leftoverDbRowsCount: 0`).

## 3. UI & Spectator Notes

- **Local 3D Pose Rendering vs Video Streaming:** `SpectatorPanel.tsx` renders watched drivers using local Three.js 3D pose interpolation synced every `1.5 s` via `/api/danfo/races` (explicitly labelled `Local 3D pose rendering (server-synced · not video stream)`). True WebRTC/video streaming is not used.
- **Minor HUD Overlap on Embedded `1280×720`:** Moving the compact live-race `ROOM` card to `left-4 top-[235px]` cleared all upper-right toolbar buttons (`Parts [U]`, `Auto Shop [G]`), though inside the TRC site shell it currently sits over the top-left `OSHODI INTERCHANGE` header card (`top-[285px]` or docking it inside the HUD container would eliminate that overlap).

## 4. External API Keys & Pre-Existing Dirty Working Tree

- `TOMTOM_API_KEY`, `OPENWEATHER_API_KEY`, `NEXT_PUBLIC_MAPBOX_TOKEN`: not configured in `.env.local`; `/api/danfo/conditions` continues returning honestly labelled `SIMULATED` data. Waze for Cities requires a municipal partnership; Google Maps is excluded for ToS compliance.
- Pre-existing unrelated dirty working-tree files (`oshodi_v5/`, `oshodi_v6/`, `DanfoGameClient.tsx`, `TRCPlatformBridge.ts`, `worldClock.ts`, `gameData.ts`, `autoPartsService.ts`, `maintenanceService.ts`, `productionBridge.ts`, `realtimeSync.ts`, `src/app/api/danfo/ads/`, `src/app/api/danfo/sessions/`, `20261393_trc_danfo_multiplayer_and_ads.sql`, and unrelated `trc-boxing` changes) remain strictly untouched and unstaged.
