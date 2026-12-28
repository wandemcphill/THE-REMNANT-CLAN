# TRC Danfo — Implementation Status Ledger

**Branch:** `feat/danfo-playable-release-1`  
**Starting Baseline:** `7e3095901e90b71dc4972d1889827ac4abb6b796`  
**Updated:** 2026-12-28 (Multiplayer Reliability, Character LOD & 3-Account Completion Closure)

## Initial Development Programme (P0–P11 & V9 Tile Batching)

| Phase | Title | Status | Commit SHA | Key Files |
|---|---|---|---|---|
| **P0–P11** | Full Lagos World, OSM Geography, Traffic, Nav, Economy, Events, Calendar, Ads, Initial MP & Audio | ✅ Complete | `a683068`..`a7af2e7` | See git history & `MASTER_PLAN.md` |
| **Tile Batching** | V9 Material Batching (`783 → 223` draw calls), Initial `trc_danfo_races` SQL & Hub Menus | ✅ Complete | `785fa81` | `oshodiTileStreamer.ts`, `20261401_trc_danfo_races.sql`, `OperationsHub.tsx` |
| **Release Hardening** | RLS Lock (`service_role` writes), UI Rooms, Spectator Panel, Adaptive Scale & Textured Shopfronts | ✅ Complete | `823e4de`..`ac19c81` | `20261402_trc_danfo_races_hardening.sql`, `InteractiveLagosMapModal.tsx`, `lagosUrbanEnvironmentBuilder.ts` |

## Multiplayer Completion Reliability & Major Performance Optimisation (Phases 1–7)

| Phase | Title | Status | Commit SHA | Key Files |
|---|---|---|---|---|
| **Phase 1 & 2** | Atomic Postgres Progress/Ranking RPC, Bounded Retry + Backoff/Jitter + Reconciliation & Spatial/Corridor Validation | ✅ Complete | `717cc61`, `ab0348f` | `20261403_trc_danfo_races_atomic_rpc.sql`, `raceStoreAdmin.ts`, `raceSyncClient.ts`, `multiplayerRaceService.ts`, `races/route.ts`, `raceReliabilityAndValidation.test.ts` |
| **Phase 3 & 4** | Distance-Based Character LOD (`near_skinned` / `medium_rig` / `far_proxy` GPU Instanced Crowd) & `Ultra-Low` / `Low` / `Medium` / `High` Presets | ✅ Complete | `143da59`, `ab0348f` | `characterLodCrowd.ts`, `trafficAndPedestrians.ts`, `LagosEngineController.ts`, `oshodiTileStreamer.ts`, `worldBuilder.ts`, `OperationsHub.tsx`, `types/index.ts`, `characterLodCrowd.test.ts` |
| **Phase 5** | Multi-Preset Live Authenticated Benchmark on `Intel HD Graphics 620` | ⚠️ Measured honestly (below 30 FPS on HD 620; `SkinnedMesh` cut `176 → 0..21`) | *this commit* | `docs/visual-evidence/trc-danfo/reliability-and-perf-closure/verification_meta.json` |
| **Phase 6** | Read-Only Spectator Freshness (`1.5 s` polling, `LIVE`/`LAGGING`/`STALE`, reconnect banner, local 3D pose vs video clarity) | ✅ Complete | `b9ffbe7` | `SpectatorPanel.tsx`, `TRCDanfoGame.tsx`, `spectatorFreshness.test.ts` |
| **Phase 7** | 3-Account Completed Race (`AH7TEJ`: both finish, `completed`, `#1 B` & `#2 A` persisted, `0` leftover rows), Full Tests & Docs | ✅ Complete | `5b49e43` | `docs/visual-evidence/trc-danfo/reliability-and-perf-closure/`, updated programme docs |

## World-Rendering, Character LOD Crowd & Race CAS Hardening

| Phase | Title | Status | Key Files |
|---|---|---|---|
| **Phase 1 & 3** | Extended Character LOD (`farProxyM: 205–420 m`), 14-Rig Articulated Medium Pool & 140-Actor Deterministic Off-Road Lagos Street Crowd (`market_trader`, `bus_stop_commuter`, `sidewalk_walker`, `zebra_crosser`) | ✅ Complete | `characterLodCrowd.ts`, `trafficAndPedestrians.ts`, `characterLodCrowd.test.ts` |
| **Phase 2** | Reversible Non-PBR `MeshLambertMaterial` Tier (`ultra_low`/`low`) + Sunny Sky-Fill Boost, Runtime Simplified Tile `LOD1Proxy` (replacing empty `132 B` shells), AI Vehicle GLB Distance LOD (`-78%` traffic tris), Urban `maxRadiusM: 580` + 4-sided Poles/Trunks | ✅ Complete | `presetMaterials.ts`, `oshodiTileStreamer.ts`, `lagosUrbanEnvironmentBuilder.ts`, `vehicleModelLibrary.ts`, `LagosEngineController.ts`, `tileBatching.test.ts` |
| **Phase 4** | Atomic Postgres CAS RPC (`trc_danfo_apply_race_progress_cas` with `p_expected_progress_seq`, speed/teleport/consistency checks under `FOR UPDATE`), `didProgressCommitOnServer()` Verified Reconciliation & Client CAS Seq Tracking | ✅ Complete | `20261404_trc_danfo_races_cas_validation.sql`, `races/route.ts`, `raceSyncClient.ts`, `TRCDanfoGame.tsx`, `raceReliabilityAndValidation.test.ts` |
| **Phase 5 & 6** | Round 1 & 2 Authenticated HD 620 Benchmarks (`ultra_low: 6.4 → 14.1–20.3 FPS`, `0` console errors, `walletUnchanged: true`), `bucketTriangles` Diagnostics & Visual Evidence | ⚠️ Improved (`+2.2×–3.2×` on `ultra_low`, still `< 30 FPS` due to unchunked `road: 221k` tris) | `docs/visual-evidence/trc-danfo/world-rendering-perf/` |

## Protected Assets & Historical Evidence Verification

- `C:\TRC-DANFO-Geodata\prepared\blender_export\oshodi_core_lagos_world_v9.blend`: **`35,465,322` bytes** — **UNCHANGED**.
- `C:\TRC-DANFO-Geodata\prepared\blender_export\oshodi_core_lagos_world_v9_tarmac_r1.blend`: **`36,510,570` bytes** — **UNCHANGED**.
- `public/assets/world/oshodi_v9/`: **UNCHANGED**.
- Historical evidence preserved untouched: `docs/visual-evidence/trc-danfo/batching-races-menus/` and `docs/visual-evidence/trc-danfo/release-hardening-closure/`.
- TRC Platform Wallets (`trc_coin`): **`0` mutations** across all 3 accounts (`a: true, b: true, c: true`).
