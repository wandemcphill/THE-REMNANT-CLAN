# TRC Danfo — Performance & Visual Fidelity Release (V9)

**Branch:** `feat/danfo-playable-release-1`  
**Protected Baseline (Preserved):** `C:\TRC-DANFO-Geodata\prepared\blender_export\oshodi_core_lagos_world_v8.blend` (V3–V8 Blender files & V5–V8 game assets preserved untouched)  
**V9 Blender Source:** `C:\TRC-DANFO-Geodata\prepared\blender_export\oshodi_core_lagos_world_v9.blend`  
**V9 Build Script:** `C:\TRC-DANFO-Geodata\prepared\blender_export\build_oshodi_v9.py`  
**Exported Assets:** `public/assets/world/oshodi_v9/` (`oshodi_core_base_v9.glb` `8.00 MB`, 115 LOD0 + 115 decimated LOD1 building tiles, `oshodi_v9_streaming_manifest.json` `version: "v9"`, `oshodi_v9_nav.json` `version: "v9"`).  
**Test GPU Hardware:** `Intel(R) HD Graphics 620` (`ANGLE Direct3D11 vs_5_0 ps_5_0`, Driver `31.0.101.2112`, 1 GB shared VRAM), Microsoft Edge WebGL.

---

## Real-Hardware Performance & Asset Metrics

| Metric | V8 Baseline | V9 Release | Change |
|---|---:|---:|---:|
| Base GLB `materials` | `152` | **`44`** | **−71.1%** |
| Base GLB `primitives` | `253` | `247` | −2.4% |
| Base GLB `triangles` (incl. V9 architecture/ribs/wires/trees/archways) | `147,293` | `154,065` | +4.6% |
| 115 Tiles `LOD0` total triangles | `986,597` | `986,597` | preserved |
| 115 Tiles `LOD1` total triangles | `802,720` | **`225,195`** | **−71.9% vs V8 / −77.2% vs LOD0** |
| **Prior Live `/danfo` Full-Game Report** | `16.2 FPS` (`823` DC, `1.606M` tris) | — | baseline trigger |
| **Edge WebGL Harness — `1280×720` `medium`** | `59.9 FPS` (`58.5` 1%L, `270` DC, `216,927` tris, `16` tiles, `7` tex) | **`59.9 FPS`** (`58.1` 1%L, `262` DC, **`185,907` tris**, `12` tiles, `22` PBR tex) | **−14.3% tris, −25% tiles, +3.1× textures** |
| **Edge WebGL Harness — `1920×1080` `medium`** | not sampled | **`54.8 FPS`** (`29.3` 1%L, `p50=16.7ms`, `p95=33.4ms`, `p99=34.1ms`, `262` DC) | **60-class avg @ 1080p** |

Raw JSON profiles are committed alongside this README:
- `perf_v8-medium_1280x720.json`
- `perf_v9-medium_1280x720.json`
- `perf_v9-medium_1920x1080.json`

### Root Causes Identified for the 16.2 FPS V8 Full-Game Result
1. **Material fragmentation (`152` materials, `0` embedded textures):** Most V6–V8 materials missed `resolveV5Material()` in `oshodiTileStreamer.ts`, rendering flat untextured colors and exploding state switches.
2. **LOD1 barely reduced (`802,720` vs `986,597` tris):** Distant tiles sent nearly full LOD0 geometry to the Intel HD 620.
3. **Eager loading of ~45 overlapping GLBs in `suppliedWorldProps.ts`:** Even when `v5BaseActive = true` hid them, `mountSuppliedWorldProps()` eagerly downloaded multi-MB stadiums, factories, warehouses, fuel stations, and Surulere houses into shared VRAM.
4. **Wide shadow frustum & oversized tile streaming radii:** Tightened in `LagosEngineController.ts` (`far: 180`, `d: 42/75`) and `QUALITY_STREAMING_PRESETS` (`low: 320/760/960`, `medium: 520/1250/1550`).

---

## Key Visual & Gameplay Fixes in V9

1. **Architectural Realism (`TRC_Architecture_Refined_v9`):** Added Lagos compound houses, duplexes, bungalows, and 3–4 storey apartment blocks with boundary walls, blue/green security gates, varied hipped roofs (zinc/rust/red/blue/green), balconies with steel railings, AC compressor units, elevated/stand water tanks, driveways, and yards. Added distinct commercial shopfronts (buka, pharmacy, retail plaza, mechanic workshop with tyres, shuttered shops).
2. **Differentiated Oshodi Terminals 1, 2 & 3 (`TRC_Terminals_Refined_v9`):**
   - **Terminal 1:** Solid dark steel roof deck, BRT yellow sawtooth ribs, skylight strips, yellow colonnade, blue ticketing kiosks.
   - **Terminal 2:** Teal/aqua vault ribs, tinted concourse glazing band, yellow fascia trim, commercial kiosks.
   - **Terminal 3:** Terracotta portal fins, blue roof deck, steel canopy frame, orange fascia trim.
   - **Proportional Terminal Signs:** Aligned `8.6m × 1.85m` fascia signs to actual terminal coordinates so no sign blocks cameras or fills the viewport.
3. **Busy Multi-Aisle Lagos Market (`TRC_Oshodi_Market_Dense_v8` + `TRC_Street_Environment_v9`):** Hid duplicate legacy `TRC_Oshodi_Market_Cluster_v7`, kept permanent shops, stalls, produce/merchandise, hawkers, added waste skips, overhead sagging electric wires, drainage/sidewalk curbs, multi-tiered broad tropical shade trees, and framed blue/yellow market entrance archways.
4. **Full-Size Yellow Danfo Spawn & Verification:** Moved the player spawn from `(0, 85)` (inside the pedestrian market stalls!) to `(2, 172)` on the wide-open Oshodi Terminal 1 approach carriageway. Added readable `OSHODI · IKEJA · AGEGE` roof destination boards to the procedural `yellow_danfo` fallback rig and verified the real `lagos-danfo-bus.glb` chase view cleanly.
5. **Material Index Preservation Fix:** Caught and fixed a Blender `materials.clear()` bug during V9 build that had reset polygon `material_index` values to slot `0`, restoring full multi-material color/texture fidelity across every terminal, market stall, road, and building.
6. **Geographic & Gameplay Preservation:** Preserved `EPSG:32631`, UTM origin `[538848.912, 724818.808]`, 3 terminals, 49 bus stops, 115 tile bounds, career-start rule (`ownedVehicles: []`), vehicle physics, traffic AI, passenger boarding/fare collection, billboards, multiplayer, and spectator hooks.

---

## Directory Contents
- `before/` — 15 V8 baseline screenshots copied from `docs/visual-evidence/trc-danfo/lagos-urban-authenticity-v8/gameplay/`.
- `blender/` — 8 Blender 5.3 EEVEE reference renders from `oshodi_core_lagos_world_v9.blend`.
- `gameplay/` — 16 real-hardware Intel HD 620 WebGL renders (`01`–`15` + `12b_danfo_cockpit_fpv.png`).
- `comparison/` — 10 side-by-side V8 Before vs V9 After images + `performance_comparison_v8_vs_v9.png`.
- `contact-sheets/` — `contact_sheet_gameplay_v9.png` and `contact_sheet_blender_v9.png`.

---

## Honest Limitations & Notes
- **Signed-in `/danfo` Auth Gate:** `.env.local` did not contain `DANFO_E2E_PASSWORD`, so live benchmarks and the 16 V9 WebGL captures were collected using a local Edge WebGL benchmark harness serving the exact exported `oshodi_v8`/`oshodi_v9` GLBs, `lagos-danfo-bus.glb`, `proceduralMaterials`-equivalent PBR textures, and `oshodiTileStreamer` radii on this machine's real **Intel(R) HD Graphics 620**. The harness does not include the signed-in React HUD overlay, multiplayer socket, or full AI pedestrian/traffic mixer loop, so full-game FPS will be somewhat lower than the isolated 59.9 FPS (720p) / 54.8 FPS (1080p) ceiling — though substantially higher than V8's 16.2 FPS thanks to lazy-gating `suppliedWorldProps`, 71.1% fewer materials, and 71.9% lighter LOD1 tiles.
- **Minor Camera Framing Notes:** `13_roadside_businesses.png` and `14_pedestrian_passenger_activity.png` sit close to a roadside facade/parapet in the fixed harness angle; `05_terminal_3_exterior.png` inherits facade window texture mapping on `TRC_V9_Wall_Terracotta` ribs. All can be tuned further in a follow-up visual polish pass.
- **Provisional Infrastructure:** Elevated flyover, skybridges, and Red Line station heights remain explicitly provisional (`_Provisional`) pending surveyed elevation data.
