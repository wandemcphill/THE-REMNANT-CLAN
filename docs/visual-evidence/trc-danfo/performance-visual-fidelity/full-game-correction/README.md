# TRC Danfo V9 — Full-Game Performance Correction Report

**Branch:** `feat/danfo-playable-release-1`  
**Baseline Commit:** `2f731c11fe92d80d6274d23d38b58114ff57cae0`  
**GPU Hardware:** `Intel(R) HD Graphics 620` (`ANGLE Direct3D11 vs_5_0 ps_5_0`, Driver `31.0.101.2112`, 1 GB shared VRAM)  
**Browser:** Microsoft Edge (visible foreground window, `dpr: 1`)  
**Supabase Project Host:** `jjpuqygbteoqeutgvuab.supabase.co` *(reused existing `danfo_qa_v9@members.theremnantclan.local` QA user; **zero** additional balance, wallet, or financial ledger mutations performed during this correction pass.)*

---

## Executive Summary

We identified and removed the major runtime rendering costs inside the **actual authenticated `/danfo` game** (no V10, no Blender changes, no isolated harness):

1. **5-GLB Authentic Lagos Traffic Pool** (`trafficAndPedestrians.ts`): Reduced from loading all **23** multi-MB GLBs (`28` agents) down to **5 core Lagos models** (`lagos-danfo-bus.glb`, `korope-bus.glb`, `keke-napep.glb`, `city-transit-bus.glb`, `green-sedan-car.glb`; `10` agents) with `95m` visibility culling.
2. **Eliminated Duplicate Mixamo + Ara3D Character Bloat** (`LagosEngineController.ts`, `universalAnimationLibrary.ts`, `trafficAndPedestrians.ts`):
   - Stopped loading the redundant legacy Mixamo FBX library alongside UAL.
   - Capped the Ara3D rigged Nigerian character pool from `10` templates to **`2` (1 male + 1 female)**.
   - Capped full skinned UAL pedestrians to **8 waiting passengers + 4 roadside NPCs** (distant pedestrians keep lightweight zero-texture articulated rigs and cull at `55m`–`65m`).
3. **Hard-Suppressed Legacy `suppliedWorldProps` Before Frame 0** (`worldBuilder.ts`): Defaulted `v5BaseActive = true` so **`0` overlapping stadium/factory/warehouse/Surulere GLBs** are downloaded during Oshodi V9 startup (verified `suppliedPropRequestCount: 0`!).
4. **Tighter Spatial Tile Streaming & Shadow Pass** (`oshodiTileStreamer.ts`, `LagosEngineController.ts`):
   - Tightened `QUALITY_STREAMING_PRESETS` (`medium: 420/920/1150`), cutting active tiles **`16 → 10`**.
   - Disabled the costly full-scene directional shadow-map pass on `low`/`medium` (kept on `high`), preserving `RoomEnvironment` PBR lighting + soft vehicle contact shadows.
5. **Rebuilt Production `.next` + Fixed Spawn & Cockpit Camera** (`vehicleFactory.ts`, `LagosEngineController.ts`):
   - Spawn moved off the green building wall onto the clear Oshodi Terminal 1 approach road.
   - Nudged `yellow_danfo` cockpit camera forward (`driverZ + 0.85`), eliminating rear/interior mesh clipping (`after/11_yellow_danfo_cockpit.png`).

---

## Real Authenticated Full-Game Results (`Intel(R) HD Graphics 620`)

| Metric | Before (`2f731c1`, Stale) | After Round 1 | After Round 2 (Final) | Change |
|---|---:|---:|---:|---:|
| **Initial Load Time** | `26,679 ms` | `17,149 ms` | **`14,381 ms`** | **−46.1%** |
| **`suppliedPropRequestCount`** | `~45` | `0` | **`0`** | **−100%** |
| **`uniqueVehicleGlbCount`** | `23` | `5` | **`5`** | **−78.3%** |
| **Active Building Tiles** | `16` | `10` | **`10`** | **−37.5%** |
| **Avg Triangles (`1280×720`)** | `1,578,444` | `905,214` | **`682,479`** | **−56.8%** |
| **Avg Draw Calls (`1280×720`)** | `1,335` | `1,109` | **`939`** | **−29.7%** |
| **Max Textures (`1280×720`)** | `541` | `340` | **`277`** | **−48.8%** |
| **Overall FPS (`1280×720`)** | `3.1 FPS` (`~8.6` landmarks) | `9.3 FPS` | **`17.6 FPS` (`21.7` T1 peak)** | **+5.7× overall / +2.0× landmarks** |
| **1% Low FPS (`1280×720`)** | `2.1 FPS` | `3.3 FPS` | **`10.0 FPS` (`14.7` T1)** | **+4.8×** |
| **p50 / p95 / p99 (`1280×720`)** | `100.4 / 167.2 / 466.8 ms` | `66.6 / 83.6 / 300.0 ms` | **`50.2 / 83.5 / 100.2 ms`** | **−50% p50 / −78.5% p99** |
| **Overall FPS (`1920×1080`)** | `9.3 FPS` (`6.0` 1%L) | `13.4 FPS` | **`17.3 FPS` (`10.0` 1%L, `20.6` T2)** | **+86% FPS** |
| **Console Errors** | `0` | `0` | **`0`** | clean |

### Honest Assessment of Remaining Gap to 30 FPS
- Full-game performance **improved massively** (`3.1 → 17.6 FPS` overall @ 720p, `9.3 → 17.3 FPS` @ 1080p, `−56.8%` triangles, `−48.8%` textures, `−78.5%` p99 stall spikes), **but Intel(R) HD Graphics 620 integrated graphics is still below the 30 FPS target** in the complete game.
- Remaining cost: `~939` draw calls, `~682K` triangles, and `~277` textures across the 5 vehicle GLBs, 2 Ara3D rigged character templates (cloned materials), and unbatched `oshodi_v9` base primitives + 10 streamed tiles. Reaching 30+ FPS on Intel HD 620 requires GPU-side instancing/material-atlas baking of the base corridor and shared non-cloned character materials in a future dedicated pass.

---

## Gameplay & Verification Summary
- **Vitest (`core.test.ts` + `v5Integration.test.ts`):** `24 / 24 passed`
- **Production Build (`npm run build`):** Passed (225 routes, 0 TypeScript errors)
- **Live Driving Verified:** `after/12_yellow_danfo_driving.png` shows the full-size Yellow Danfo driving at **`37 KM/H · GEAR 3 · 89°C`** (`posBefore: [-21.53, 0, 188]` → `posAfterAccel: [-36.47, 0.59, 194.17]` → `posAfterBrake: [-43.77, 0.6, 194.21]`).
- **Chase & Cockpit Cameras Verified:** Clear third-person Danfo chase (`after/10_yellow_danfo_chase.png`) and zero-clip windshield cockpit view (`after/11_yellow_danfo_cockpit.png`).

---

## Contents
- `before/` — 14 screenshots from `2f731c1` prior to optimisation.
- `after/` — 14 fresh authenticated full-game screenshots (incl. `12_yellow_danfo_driving.png`).
- `comparison/` — Side-by-side comparisons + `full_game_correction_chart.png`.
- `full_game_perf_1280x720.json`, `full_game_perf_1920x1080.json`, `correction_meta.json`.
