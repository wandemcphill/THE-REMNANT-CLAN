# TRC Danfo V9 — Authenticated Full-Game Acceptance Report

**Branch:** `feat/danfo-playable-release-1`  
**V9 HEAD Tested Against:** `ddc6c40f6a9b8b62dcd4f79660f4c116dade1a20` (production `.next` build from `24deba7` prior to spawn rebuild)  
**GPU Hardware:** `Intel(R) HD Graphics 620` (`ANGLE (Intel, Intel(R) HD Graphics 620 (0x00005916) Direct3D11 vs_5_0 ps_5_0, D3D11)`, Driver `31.0.101.2112`, 1 GB shared VRAM)  
**Browser:** Microsoft Edge (visible foreground window, `dpr: 1`)  
**Target URL:** `http://localhost:3005/danfo`  
**Authenticated QA Account:** Dedicated seeded account (`danfo_qa_v9@members.theremnantclan.local`, funded `₦5,000,000` banked + `₦500,000` cash, signed in via standard Supabase SSR cookie flow; no credentials hardcoded or committed).

---

## Executive Verdict

- **V9 Asset Integration & Gameplay Flow:** **PASSED** (`oshodi_v9_streaming_manifest.json`, `oshodi_core_base_v9.glb`, `lagos-danfo-bus.glb` all loaded with HTTP 200; **0 console errors**; Yellow Danfo `KJA-692XY` purchased for `₦1,850,000`; acceleration, steering, braking verified).
- **Full-Game Performance Target (≥ 30 FPS on Intel HD 620):** **NOT PASSED (HONEST FAIL)**  
  While the **isolated** V9 world runs at **59.9 FPS @ 1280×720 / 54.8 FPS @ 1920×1080**, the **complete authenticated `/danfo` game** runs at **~8.6 FPS landmark avg (`3.1 FPS` overall incl. stall spike) @ 1280×720** and **`9.3 FPS` @ 1920×1080** on Intel(R) HD Graphics 620.

---

## Real Authenticated Full-Game Measurements vs Isolated V9 Harness

| Metric | Isolated V9 Harness (`1280×720`) | Authenticated Full Game (`1280×720`) | Authenticated Full Game (`1920×1080`) |
|---|---:|---:|---:|
| **Average FPS** | `59.9 FPS` | **`3.1 FPS`** (overall) / **`~8.6 FPS`** (9-landmark avg) | **`9.3 FPS`** |
| **1% Low FPS** | `58.1 FPS` | `2.1 FPS` | `6.0 FPS` |
| **Frame Time p50 / p95 / p99** | `16.7 / 16.8 / 17.2 ms` | `100.4 / 167.2 / 466.8 ms` | `100.1 / 150.0 / 166.8 ms` |
| **Avg Draw Calls** | `262` | **`1,335`** (+1,073!) | **`1,328`** |
| **Avg Triangles** | `185,907` | **`1,578,444`** (+1.39M!) | **`1,557,157`** |
| **Max Geometries** | `257` | **`1,136`** | **`1,143`** |
| **Max Textures** | `22` | **`541`** (+519!) | **`550`** |
| **Avg Visible Meshes** | `559` | **`1,646`** | **`1,653`** |
| **Active Building Tiles** | `12` | **`16`** | **`16`** |
| **Console Errors** | `0` | `0` | `0` |
| **Initial Load Time** | — | `26,679 ms` | — |

### Per-Landmark Breakdown (`1280×720`, Authenticated Full Game)

| View | FPS | 1% Low | Draw Calls | Triangles | Tiles |
|---|---:|---:|---:|---:|---:|
| `01_aerial_oshodi` | `7.2` | `6.1` | `1,726` | `1,762,645` | `16` |
| `02_terminal_1_exterior` | `7.0` | `4.3` | `1,086` | `1,457,553` | `16` |
| `03_terminal_2_exterior` | `10.1` | `8.5` | `1,190` | `1,554,009` | `16` |
| `04_terminal_3_exterior` | `10.3` | `8.4` | `1,083` | `1,449,183` | `16` |
| `05_residential_compounds` | `6.4` | `3.7` | `1,445` | `1,636,725` | `16` |
| `06_market_exterior` | `8.6` | `5.5` | `1,423` | `1,658,949` | `16` |
| `07_market_interior` | `9.1` | `7.5` | `1,505` | `1,681,013` | `16` |
| `08_commercial_street` | `9.2` | `8.4` | `1,299` | `1,447,927` | `16` |
| `09_flyover_skybridges` | `9.2` | `8.4` | `1,258` | `1,557,991` | `16` |

---

## Gameplay Verification Results

| Check | Status | Notes |
|---|---|---|
| Seeded & funded QA account login | **PASS** | `Continue Career`, `Day 1 · Banked ₦5,000,000` |
| V9 manifest & base GLB loaded | **PASS** | `v9ManifestOk: true`, `v9BaseOk: true`, `19` V9 asset requests |
| Yellow Danfo purchase (`₦1,850,000`) | **PASS** | Purchased `KJA-692XY`, `Owned: 1`, `Banked: ₦3,150,000` |
| Acceleration, steering & braking | **PASS** | `[0, 0, 148]` → `[-2.01, 0, 162.38]` (W+D) → `[-3.89, 0, 165.69]` (S) |
| Spawn position check | **NEEDS REBUILD** | Running `.next` build was compiled prior to `(2, 172, 0)` source edit, so spawn was still `[0, 0, 148]` beside a green building wall (`10_yellow_danfo_chase.png`) |
| Cockpit camera | **PASS (with clipping)** | Switched cleanly to `COCKPIT` HUD mode (`9 KM/H · GEAR 1`); slight rear/interior mesh clip visible |
| Showroom `Escape` key | **MINOR UX** | Auto Shop modal did not close on `Escape` (closed cleanly via `X` button) |
| District billboards visible | **PASS** | `SEE YOUR ADVERTS H...` billboard visible in `02_terminal_1_exterior.png` |
| Zero runtime console errors | **PASS** | `consoleErrorCount: 0` |

---

## Why Full Game Runs at ~9 FPS While Isolated V9 Runs at 59.9 FPS

The isolated V9 scene proves **`oshodi_v9` itself is NOT the bottleneck** (`185,907` tris, `262` DC, `22` textures → `59.9 FPS`). The remaining **+1.39M triangles, +1,073 draw calls, and +519 textures** inside the full game come from non-V9 runtime content loaded concurrently:
1. **23 full-size AI `VEHICLE_GLB_CATALOG` models** (2 MB each, ~500+ textures combined, unshared materials, uninstanced draw calls) + **Mixamo/UAL rigged pedestrians & mechanics**.
2. **`suppliedWorldProps` / synthetic Lagos `worldBuilder` objects** loading/staying resident before `v5BaseActive` flips or when the build predates lazy gating.
3. **16 active building tiles** streamed in production (vs 12 in the `medium` harness radius).
4. **Full React HUD + realtime overlays + shadow pass** on Intel HD Graphics 620's 1 GB shared VRAM.

---

## Contents
- `screenshots/` — 13 real authenticated full-game PNG captures (`00_title_screen_authenticated.png`, `00b_auto_shop_or_game.png`, `00_live_gameplay_1280x720.png`, `01`–`09`, `10_yellow_danfo_chase.png`, `11_yellow_danfo_cockpit.png`).
- `full_game_perf_1280x720.json` — Raw 1280×720 frame timings, percentiles, draw calls, triangles, memory, and GPU info.
- `full_game_perf_1920x1080.json` — Raw 1920×1080 frame timings, percentiles, draw calls, triangles, memory, and GPU info.
- `acceptance_meta.json` — Load time, asset flags, driving test deltas, and console error count.
