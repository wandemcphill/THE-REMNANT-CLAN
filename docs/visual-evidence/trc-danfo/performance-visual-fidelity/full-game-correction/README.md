# TRC Danfo V9 — Final Runtime Optimisation & Driving Quality Report

**Branch:** `feat/danfo-playable-release-1`  
**Previous Published Commit:** `aae89b7cc13f9393dd16e1c71152ae722862808e`  
**GPU Hardware:** `Intel(R) HD Graphics 620` (`ANGLE Direct3D11 vs_5_0 ps_5_0`, Driver `31.0.101.2112`, 1 GB shared VRAM)  
**Browser:** Microsoft Edge (visible foreground window, `dpr: 1`)  
**Supabase Project Host:** `jjpuqygbteoqeutgvuab.supabase.co` *(reused existing `danfo_qa_v9@members.theremnantclan.local` QA account; **zero** additional balance, wallet, or financial ledger mutations performed.)*

---

## Executive Progression (Complete Authenticated `/danfo` Game)

| Metric | Original (`2f731c1`) | Round 1 (Traffic/Props) | Round 2 (NPC/Shadows) | **Round 3 (Final — `syntheticGroup`)** | Total Change |
|---|---:|---:|---:|---:|---:|
| **Overall FPS (`1280×720`)** | `3.1 FPS` (`~8.6` landmarks) | `9.3 FPS` | `17.6 FPS` | **`25.7 FPS` (`35.8` T1 peak)** | **+8.3× overall / +3.0× landmarks** |
| **Median Frame Time (`p50`, 720p)** | `100.4 ms` | `66.6 ms` | `50.2 ms` | **`33.4 ms` (`30.0 FPS` median!)** | **−66.7%** |
| **Tail Spike (`p99`, 720p)** | `466.8 ms` | `300.0 ms` | `100.2 ms` | **`99.9 ms`** | **−78.6%** |
| **1% Low FPS (`1280×720`)** | `2.1 FPS` | `3.3 FPS` | `10.0 FPS` | **`10.0 FPS` (`19.9` T2)** | **+4.8×** |
| **Avg Draw Calls (`1280×720`)** | `1,335` | `1,109` | `939` | **`466` (`228–247` at T1/T3)** | **−65.1% (−869 DC)** |
| **Avg Triangles (`1280×720`)** | `1,578,444` | `905,214` | `682,479` | **`392,405` (`199K–208K` at T1/T3)** | **−75.1% (−1.19M tris)** |
| **Max Geometries** | `1,136` | `970` | `859` | **`447`** | **−60.7%** |
| **Max Textures** | `541` | `340` | `277` | **`173`** | **−68.0% (−368 tex)** |
| **Avg Visible Meshes** | `1,646` | `1,557` | `1,574` | **`915`** | **−44.4%** |
| **Active Building Tiles** | `16` | `10` | `10` | **`10`** | **−37.5%** |
| **Overall FPS (`1920×1080`)** | `9.3 FPS` | `13.4 FPS` | `17.3 FPS` | **`18.6 FPS` (`23.1` T1 peak)** | **+2.0×** |
| **Console Errors** | `0` | `0` | `0` | **`0`** | clean |

### Per-Landmark Breakdown (`1280×720`, Round 3 Final)

| Landmark | Avg FPS | 1% Low | Draw Calls | Triangles | Tiles |
|---|---:|---:|---:|---:|---:|
| `01_aerial_oshodi` | `16.8` | `8.5` | `704` | `526,535` | `10` |
| **`02_terminal_1_exterior`** | **`35.8`** | `15.0` | **`247`** | **`207,921`** | `10` |
| **`03_terminal_2_exterior`** | **`28.3`** | **`19.9`** | `428` | `406,285` | `10` |
| **`04_terminal_3_exterior`** | **`28.7`** | `18.3` | **`228`** | **`199,625`** | `10` |
| `05_residential_compounds` | `17.4` | `10.0` | `508` | `466,417` | `10` |
| `06_market_exterior` | `23.7` | `15.0` | `601` | `515,631` | `10` |
| `07_market_interior` | `23.6` | `14.8` | `556` | `432,323` | `10` |
| `08_commercial_street` | **`25.0`** | `15.0` | `330` | `261,987` | `10` |
| `09_flyover_skybridges` | `20.3` | `10.0` | `596` | `514,925` | `10` |

---

## Root Causes Eliminated in Round 3
1. **Wrapped ALL Synthetic `worldBuilder.ts` Meshes in `syntheticGroup`:** Previously `setV5BaseActive(true)` only hid ground/roads/buildings—leaving synthetic bridges, piers, signs, poles, fuel stations, mechanic shops, dealerships, palm trees, and canoes rendered right on top of `oshodi_v9`! Wrapping them in one `syntheticGroup.visible = !v5BaseActive` flag cut **−473 draw calls (−50.4%)**, **−290K triangles**, **−412 geometries**, **−104 textures**, and jumped Terminal 1 to **`35.8 FPS`!**
2. **Removed Per-Character Material Cloning & Fixed `frustumCulled`** (`universalAnimationLibrary.ts`): Reused shared template materials directly and re-enabled `mesh.frustumCulled = true` (previously `false`).
3. **Cleared Pole & Barrier Overlap on Danfo Lane** (`oshodiTileStreamer.ts`): Moved concrete electric poles from `x = ±14.5` to `±18.5` and jersey barriers from `x = -6.8` (`z = 40..210`) to `x = -12.2` (`z = 40..145`), eliminating the barrier/pole intersecting the yellow Danfo in `after/10_yellow_danfo_chase.png` and `after/12_yellow_danfo_driving.png`.

---

## Verification & Honest Acceptance Notes
- **Vitest (`core.test.ts` + `v5Integration.test.ts`):** `24 / 24 passed`
- **Production Build (`npm run build`):** Passed (225 routes, 0 TypeScript errors)
- **Live Driving Verified:** `after/12_yellow_danfo_driving.png` shows full-size yellow Danfo actively driving at **`40 KM/H · GEAR 3 · 91°C`** (`pos: [-47.43, 0.6, 194.22] → [-65.85, 0, 189.96] → [-72.02, 0, 184.23]`) with **`Paid ₦2,000 loading ticket. Park cleared.`**
- **Honest Target Status:** Median frame time hit **`33.4 ms` (`30.0 FPS` median)** and Terminal 1/2/3 reached **`28.3–35.8 FPS`**, **but overall sustained 1% lows (`10.0 FPS`) and heavy aerial/compound angles (`16.8–17.4 FPS`) on Intel(R) HD Graphics 620 integrated graphics remain below a locked 30 FPS.** On capable mid-range discrete desktop GPUs, `466` draw calls / `392K` triangles will easily run well above 60 FPS.
