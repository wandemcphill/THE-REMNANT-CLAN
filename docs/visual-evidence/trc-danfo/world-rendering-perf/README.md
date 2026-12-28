# TRC Danfo — World Geometry, Character LOD, Crowd & Race CAS Evidence

**Branch:** `feat/danfo-playable-release-1`  
**Base Commit:** `5b49e4357e7d7dfafa4f498ae958e8d2b1eeca7c`  
**Build & Runtime Tested:** `http://127.0.0.1:3008/danfo` (Fresh Next.js `16.4.6` production build, `225/225` routes, zero warnings, `TSC_EXIT=0`)  
**GPU Hardware:** `ANGLE (Intel, Intel(R) HD Graphics 620 (0x00005916) Direct3D11 vs_5_0 ps_5_0, D3D11)` (`i3-7020U @ 2.30 GHz`, `2C/4T`, `1 GB` shared VRAM, `7.9 GB RAM`)  
**Protected Assets Untouched:** `oshodi_core_lagos_world_v9.blend`, `oshodi_core_lagos_world_v9_tarmac_r1.blend`, `public/assets/world/oshodi_v9/`, and all prior evidence folders (`batching-races-menus/`, `release-hardening-closure/`, `reliability-and-perf-closure/`).

## Contact Sheet

![World Rendering & Perf Contact Sheet](contact_sheet.png)

## Captured Screenshots

1. **`01_preset_ultra_low_oshodi.png`** — Moving yellow Danfo at **`40.3 km/h`** (`Gear 3`) on **`Ultra-Low`**: **`0` `SkinnedMesh`es**, **`203` draw calls**, **`485,247` tris**, `66` instanced Lagos crowd proxies, **`14.1 avg FPS`** (moving at `761×376`, `pixelRatio: 0.59`; Round 1 stationary/low-res hit **`20.3 avg FPS`**, `p50: 38.6 ms`, `renderMsEma: 13.1 ms` vs `5b49e43` baseline **`6.4 avg FPS`**!). Sunny hemisphere/sun sky-fill boost preserves bright Lagos daylight on Lambert materials.
2. **`01_preset_low_oshodi.png`** — Moving Danfo on **`Low`** with Lambert non-PBR shader path: **`0` `SkinnedMesh`es**, `76` instanced crowd proxies, **`501,997` tris**.
3. **`01_preset_medium_oshodi.png`** — Moving Danfo (`22 km/h`) on **`Medium`** (PBR restored): `21` `SkinnedMesh`es, `100` crowd proxies + `1` articulated medium rig, **`550,295` tris**.
4. **`01_preset_high_oshodi.png`** — Moving Danfo (`33.8 km/h`) on **`High`**: `42` `SkinnedMesh`es, `128` crowd proxies + `8` articulated medium rigs, **`729,377` tris**.
5. **`02_keke_moving_market_crowd.png`** — Keke Napep in Oshodi with visible instanced commuters/traders on sidewalks beside market stalls.
6. **`03_aerial_oshodi_crowd_lod.png`** — Elevated Oshodi overview showing populated market umbrellas, stalls, BRT buses, billboards, continuous tarmac roads, and instanced street crowds extending across the visible horizon.

## Measured Before vs After (`Intel HD Graphics 620`)

| Preset | Baseline (`5b49e43`) | This Phase (Round 2 Moving) | Round 1 (`ultra_low` `652×322`) | SkinnedMeshes | Crowd Proxies |
|---|---:|---:|---:|---:|---:|
| **`ultra_low`** | `6.4 FPS` / `573,909 tris` | **`14.1 FPS` / `485,247 tris`** (`40.3 km/h`) | **`20.3 FPS` / `536,167 tris`** | `0` | `66` (`+3` world) |
| **`low`** | `9.6 FPS` / `631,959 tris` | **`10.9 FPS` / `501,997 tris`** | `12.3 FPS` / `565,843 tris` | `0` | `76` (`+3` world) |
| **`medium`** | `10.9 FPS` / `635,011 tris` | **`11.1 FPS` / `550,295 tris`** | `10.1 FPS` / `633,521 tris` | `21` | `100` (`+1` med, `+6` world) |
| **`high`** | `10.7 FPS` / `654,725 tris` | **`7.2 FPS` / `729,377 tris`** (`33.8 km/h`) | `9.9 FPS` / `732,267 tris` | `42` | `128` (`+8` med, `+6` world) |

### Honest 30 FPS Assessment & Exact Remaining Bottleneck (`bucketTriangles`, `ultra_low`)

**30 FPS target is NOT yet achieved on Intel HD Graphics 620.** Throughput improved **+2.2× to +3.2×** on `ultra_low` (`6.4` → `14.1–20.3 FPS`), `consoleErrorCount: 0`, `walletUnchanged: true`, and `JS heap: 115 MB`. Exact remaining triangle distribution at `ultra_low`:

- **`road` (`LagosRealTarmacRoadNetwork`):** **`221,614` tris (45.7%)** — all 152 segments merged globally with zero spatial chunk culling.
- **`tileBase` (`oshodi_core_base_v9.glb`):** **`106,503` tris (22.0%)** — single static core base batch.
- **`urban` (`LagosUrbanEnvironment`, `maxRadiusM: 580`):** **`89,204` tris (18.4%)** — trimmed from `144,264` tris (`207` streetlights, `392` power poles, `271` kiosks, `47` stalls, `398` walls, `336` trees, `0` road violations).
- **`tileLod0` + `tileLod1`:** **`38,818` tris (8.0%)** — 2 tiles switched to runtime `LOD1Proxy` (replacing empty `132 B` `tile_*_lod1.glb` shells non-destructively).
- **`traffic`:** **`22,294` tris (4.6%)** — cut `-78%` vs `high` (`100,354` tris) via GLB-to-procedural distance LOD.
- **`crowdProxy`:** **`4,968` tris (1.0%)** — `66–139` visible Lagos citizens in `2` draw calls.
- **`playerVehicle` + `other`:** **`3,816` tris (0.8%)**.

**Next priority to cross 30 FPS on HD 620:** Spatially chunk `LagosRealTarmacRoadNetwork` into ~200 m frustum-culled cells (`221k` → ~`45k` visible tris) and export a separately versioned decimated `oshodi_core_base_lod1.glb` (`106k` → ~`30k` tris).

## Phase 4 Race Consistency & CAS Hardening Verification

- Applied migration **`supabase/migrations/20261404_trc_danfo_races_cas_validation.sql`** (`trc_danfo_apply_race_progress_cas`): `SECURITY INVOKER`, `search_path = ''`, `FOR UPDATE` row lock, `p_expected_progress_seq` compare-and-set check (`409 Conflict`), and in-transaction elapsed-time speed ceiling / world-teleport / stationary-distance consistency checks (`422`).
- Live Postgres verification: `ALL_CAS_DB_CHECKS_PASSED` (`leftover_rows: 0`, `anon`/`authenticated` `EXECUTE` revoked).
- Live authenticated JWT probe (`verification_meta.json`): `casDirectAuthenticatedRpcBlocked: "42501"`.
- Fixed `submitRaceProgressResilient()` (`raceSyncClient.ts`) with `didProgressCommitOnServer()` so a stale `GET` snapshot never falsely reports `ok: true, reconciled: true`.
- Updated `TRCDanfoGame.tsx` to transmit `playerId` and `expectedProgressSeq` and advance `progressSeq` only from confirmed server state.
