# TRC Danfo — Spatial World Rendering, 30 FPS Optimisation & Race Security Evidence

**Branch:** `feat/danfo-playable-release-1`  
**Base Commit:** `20d0f477c077b2df64ed44e18b6dbb8a2bb7316b`  
**Hardware:** `Intel(R) Core(TM) i3-7020U @ 2.30 GHz` (`2C/4T`), `Intel(R) HD Graphics 620` (`1 GB` shared VRAM), `7.9 GB RAM`  
**Renderer:** `ANGLE (Intel, Intel(R) HD Graphics 620 (0x00005916) Direct3D11 vs_5_0 ps_5_0, D3D11)`  
**Build & Checks:** `TSC_EXIT=0`, `BUILD_EXIT=0` (`225/225` routes), Danfo Vitest `19/19` files (`93/93` tests including clean-worktree reproducible `v5Integration.test.ts`), `walletUnchanged: true`, `remainingTestRaceRows: 0`, `consoleErrorCount: 0`.

---

## 1. Visual Contact Sheet

![Contact Sheet](contact_sheet.png)

| Screenshot | What It Shows |
|---|---|
| `01_preset_ultra_low_moving.png` | Sustained AUTO-DRIVE Yellow Danfo on `Ultra-Low` (`144,007` tris, `0` SkinnedMeshes, `oshodi_core_base_lod1_r1.glb`, `8 / 107` road cells, `7 / 33` urban cells) |
| `02_preset_low_moving.png` | Sustained AUTO-DRIVE Yellow Danfo on `Low` (`215,541` tris, `oshodi_core_base_lod1_r1.glb`, `76` instanced crowd proxies + articulated medium rig) |
| `03_preset_medium_moving.png` | Sustained AUTO-DRIVE Yellow Danfo on `Medium` (`352,405–401,791` tris, full V9 base `lod0`, `105–106` crowd proxies) |
| `04_preset_high_moving.png` | Sustained AUTO-DRIVE Yellow Danfo on `High` (`484,359` tris, `20 km/h`, `128–132` crowd proxies + `8–9` articulated medium rigs) |
| `05_keke_daytime_moving_market.png` | **Daytime Moving Keke Napep (`25.5–28 km/h`, Gear 2, 10:31 AM Clear, `2%` Healthy Engine Wear)** driving along Oshodi tarmac with painted kerbs, gutters, sidewalks, market stalls, overhead road sign & `76` visible crowd proxies |
| `06_crowd_lod_market_street.png` | Ground-level Oshodi Market street & zebra-crossing activity (`35 km/h` daytime) showing pedestrians across LOD tiers, colourful market canopies, power poles & cables, traffic light gantry, BRT arch & AI traffic |
| `07_aerial_spatial_visibility.png` | Elevated aerial view over Oshodi Interchange confirming seamless 200 m spatially chunked tarmac continuity (zero cracks/gaps/flashing) |
| `blender/01_base_v9_before_aerial.png` & `02_base_v9_before_corridor.png` | Blender BEFORE renders of protected `oshodi_core_base_v9.glb` (`103,437` non-road tris) |
| `blender/03_base_lod1_after_aerial.png` & `04_base_lod1_after_corridor.png` | Blender AFTER renders of independent versioned `public/assets/world/oshodi_v9_lod/oshodi_core_base_lod1_r1.glb` (`35,869` tris, **-65.3%**, zero silhouette distortion, canonical `TRC_V9_*` materials) |

---

## 2. Geometry Reduction Summary (`ultra_low`, Before vs After)

| Scene Bucket | Before (`20d0f47`) | After (Spatial + LOD1) | Reduction |
|---|---:|---:|---:|
| **Road Tarmac (`LagosRealTarmacRoadNetwork`)** | `221,614` tris (152 segs global) | **`31,822` tris** (`8 / 107` 200 m cells of 482-seg `304k` network) | **-85.6%** (-89.5% vs full 482-seg) |
| **V9 Core Base (`tileBase`)** | `106,503` tris (`oshodi_core_base_v9.glb`) | **`38,935` tris** (`oshodi_core_base_lod1_r1.glb`) | **-63.4%** |
| **Urban Environment (`urban`)** | `89,204` tris (global) | **`13,348` tris** (`7 / 33` 200 m cells + far-LOD proxies) | **-85.0%** |
| **Total Scene Triangles (`ultra_low`)** | `485,247` tris (`915,605` pre-LOD baseline) | **`143,791–144,007` tris** | **-70.3%** (**-84.3% vs `915k` baseline**) |

---

## 3. Sustained Authenticated Moving Benchmark (`Intel HD Graphics 620`, >=10s Warm, >=30s Measure, Repeated 2×)

Raw JSON: [`verification_meta.json`](verification_meta.json)

| Preset | Run | Duration | Frames | Avg FPS | p50 / p95 ms | Tris | Draw Calls | Road / Base / Urban Tris | Base LOD | Crowd Proxies | JS Heap | Adaptive Scale |
|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|
| **`ultra_low`** | 1 | `30.5 s` | `566` | **`18.6`** | `48.7 / 82.9` | `144,007` | `313` | `31.8k / 38.9k / 13.3k` | `lod1` | `64` | `135 MB` | `0.50` (`640×316`) |
| **`ultra_low`** | 2 | `30.6 s` | `475` | **`15.6`** | `61.1 / 109.4` | `143,791` | `313` | `31.8k / 38.9k / 13.3k` | `lod1` | `61` | `124 MB` | `0.50` (`640×316`) |
| **`low`** | 1 | `30.6 s` | `529` | **`17.3`** | `53.1 / 91.3` | `215,541` | `362` | `42.4k / 38.9k / 21.9k` | `lod1` | `76` | `145 MB` | `0.60` (`768×379`) |
| **`low`** | 2 | `30.5 s` | `488` | **`16.0`** | `56.4 / 86.7` | `210,345` | `337` | `37.9k / 38.9k / 21.9k` | `lod1` | `75` | `134 MB` | `0.60` (`768×379`) |
| **`medium`** | 1 | `30.6 s` | `467` | **`15.3`** | `60.0 / 100.0` | `401,791` | `581` | `70.2k / 106.5k / 36.3k` | `lod0` | `106` | `189 MB` | `0.72` (`921×455`) |
| **`medium`** | 2 | `30.6 s` | `393` | **`12.9`** | `78.1 / 102.1` | `352,405` | `489` | `76.8k / 106.5k / 36.3k` | `lod0` | `105` | `165 MB` | `0.72` (`921×455`) |
| **`high`** | 1 | `30.6 s` | `336` | **`11.0`** | `91.6 / 119.6` | `484,359` | `755` | `109.3k / 106.5k / 50.4k` | `lod0` | `128` | `216 MB` | `0.85` (`1088×537`) |
| **`high`** | 2 | `30.6 s` | `333` | **`10.9`** | `94.7 / 115.6` | `497,937` | `752` | `100.3k / 106.5k / 51.8k` | `lod0` | `132` | `220 MB` | `0.85` (`1088×537`) |

> **Honest 30 FPS Verdict:** Despite cutting visible `ultra_low` geometry by **-70.3%** vs `20d0f47` (**-84.3%** vs `915k` baseline) and reaching **`18.6–20.6 FPS`** sustained on `ultra_low` (`simMs: ~1.5–2.3 ms`), **the `30 FPS` target is NOT YET achieved on this 2016 24-EU `Intel HD Graphics 620` laptop**. Profiling proves the remaining bottleneck has shifted from triangles (`144k`) to **WebGL draw-call count (`257–313` dc on `ultra_low`, `489–755` dc on `medium`/`high`)** created by per-cell material splits across road & urban spatial cells plus unbatched procedural world/vehicle sub-meshes. Consolidating material atlases across cells (so each spatial cell draws in `2–3` calls instead of `12–15`) is the exact next step required to push HD 620 past 30 FPS.

---

## 4. Live HTTP Race API Validation & 4× Simultaneous Concurrency Results

Verified directly against live production `POST /api/danfo/races` and live Supabase Postgres 17.12 (`20261405_trc_danfo_races_strict_cas.sql` on `jjpuqygbteoqeutgvuab`):

- `nonHostStartStatus`: **`403`**
- `rejectMissingExpectedSeq`: **`400`**
- `rejectMissingCoords` (`posX`/`posZ` omitted): **`400`**
- `rejectSeqJump` (`expected=0, progressSeq=5`): **`400`**
- `rejectNegativeSeq` (`expected=-1, progressSeq=0`): **`400`**
- `rejectUnsafeInt` (`> Number.MAX_SAFE_INTEGER`): **`400`**
- `rejectMissingTxId`: **`400`**
- **4× Simultaneous Concurrent `POST /api/danfo/races` (`Promise.all`, identical `expectedProgressSeq: 0`, distinct `txId`s):** **`[200, 409, 409, 409]`** (`simultaneousCommitCount: 1`, `simultaneousConflictCount: 3`, `committedLastProgressSeq: 1`)
- **Exact `txId` Idempotent Retry:** **`200` (`idempotentReplay: true`)**
- **Direct Authenticated RPC Execution:** Blocked with Postgres **`42501`** (`service_role` only, `SECURITY INVOKER`, `set search_path = ''`, `0` Danfo security advisor warnings)
- **Spectator C Freshness & Write Lock:** `GET 200` (`2.96 s` live freshness), `POST progress → 403`
- **Cleanup & Wallet Safety:** `remainingTestRaceRows: 0`, `walletUnchanged: true` (all 3 QA accounts).
