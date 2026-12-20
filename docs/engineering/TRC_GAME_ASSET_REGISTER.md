# TRC Game Asset Register

**Canonical code registry:** [`src/lib/assets/gameAssetRegistry.ts`](../../src/lib/assets/gameAssetRegistry.ts)  
**Runtime telemetry module:** [`src/lib/assets/runtimeAssetHealth.ts`](../../src/lib/assets/runtimeAssetHealth.ts)  
**Automated CI audit CLI:** `npm run assets:audit` ([`scripts/assets/audit-game-assets.mjs`](../../scripts/assets/audit-game-assets.mjs))  
**CI workflow:** [`.github/workflows/trc-game-asset-audit.yml`](../../.github/workflows/trc-game-asset-audit.yml)  
**Baseline commit:** `14c8133e15f4e79a10332efb119cf8ac0a2098b6` (`origin/main`)  
**Branch:** `feat/trc-asset-character-audit-public-discovery`

---

## 1. Status & Verification Taxonomy

TRC strictly distinguishes four levels of verification — one status never implies the next:

| Status | Meaning |
|---|---|
| `PLANNED` | Designed/specified, no source binary exists yet. |
| `PENDING_DOWNLOAD` | Listed in a manifest but binary file is absent from the repository (e.g., Lagos Property Tycoon's 13 Ara3DGen packs). |
| `TRACKED` | File exists on disk and is tracked by Git (not excluded by `.gitignore`). |
| `LICENSE_VERIFIED` | Commercial / distribution license confirmed by TRC owner. |
| `VALIDATED` | Binary parsed cleanly (`@gltf-transform/core`, FBX 7400–7700 header/skeleton check, Godot SHA-256 manifest, or image/audio/font validation) with non-zero meshes/bounds/clips. |
| `RUNTIME_LOADED` | Loader fetched and decoded the asset inside the running application (`runtimeAssetHealth` status = `loaded`, HTTP 200). |
| `RENDERED_VERIFIED` | Attached to the active scene and visually confirmed in real browser/Playwright WebGL screenshot evidence. |
| `FAILED` | Missing file, parse failure, broken rig, or silent fallback defect. |
| `DEPRECATED` | Superseded by a newer asset; retained only for compatibility. |

---

## 2. Complete TRC Game Inventory & Rendering Classifications

| Game | Route(s) | Classification | External 3D Required? | Public Preview | Auth / Age Policy |
|---|---|---|---|---|---|
| **TRC Danfo** | `/danfo` | `mixed_rendering` | Yes | Yes (`/danfo` preview) | Auth to play; no 18+ gate |
| **JAPA** | `/japa` | `mixed_rendering` | Yes | Yes (`/japa` preview) | Auth + **18+ Central Age** + suspension & WebGL2/keyboard gate |
| **Penalty Clash** | `/penalty-clash`, `/penalty-clash/*` | `rigged_character_animation` | Yes | Yes (`/penalty-clash` preview) | Auth to play; no 18+ gate |
| **Lagos Property Tycoon** | `/property-tycoon`, `/property-tycoon/*` | `godot_bundled` | Yes (Godot PCK; 13 chars pending) | Yes (hub + spectate) | Auth to join/create |
| **TRC Ludo 3D** | `/ludo`, `/ludo/computer`, `/ludo/*` | `intentionally_procedural` | No (procedural GDScript 3D + audio/avatars) | Yes (guest playable vs AI) | Auth for online/rooms |
| **TRC Chase** | `/chase`, `/arena/[matchId]` | `2d_image_backed` | No (5 raster JPEGs + Web Audio) | Yes (hub + spectate) | Auth to play |
| **Quiz Show / Quiz Arena** | `/quizzes`, `/quiz`, `/arena/[matchId]` | `mixed_rendering` | No (WebP portraits + procedural 3D backdrop + MP3/WebAudio) | Yes (guest 18-field practice) | Auth for live rooms |
| **Drop Zone / Coin Pusher** | `/arena/drop-zone`, `/arena/[matchId]` | `intentionally_procedural` | No (procedural Three.js 3D + CanvasTexture + Web Audio) | Yes (lobby + spectate) | Auth to play |
| **WHOT Arena** | `/games/whot-arena/*` | `mixed_rendering` | Yes (10 rigged Nigerian GLBs + procedural lounge/cards) | Yes (guest playable vs 20 AI tiers) | Auth for online/rooms |
| **TRC Scrabble** | `/games/scrabble/*` | `intentionally_procedural` | No (2D DOM/CSS + Web Audio) | Yes (guest solo vs AI) | Auth for online/rooms |
| **TRC Checkers / Draughts** | `/games/checkers/*` | `intentionally_procedural` | No (2D DOM + optional procedural Three.js 3D + Web Audio) | Yes (guest solo vs AI) | Auth for online/rooms |
| **TRC Raffle Studio & Broadcast Wheel** | `/raffle`, `/live/stage` | `mixed_rendering` | No for web 2D wheel; standalone Godot 3D client in `clients/trc-raffle-platform/` | Yes (`/raffle` draws/winners) | Auth + 18+ central underage/conflict block on ticket purchase |
| **Live Gift Stage Overlay** | `/arena/[matchId]`, `/live/stage` | `2d_image_backed` | No (16 WebP + 16 Pidgin voice MP3s) | Yes (spectating) | Auth to send gifts |

---

## 3. Shared Asset Cross-Game Dependency Map

| Shared Asset Group | Repository Path | Runtime Consumers | Count |
|---|---|---|---|
| **Lagos Commercial Vehicles** (`korope-bus`, `lagos-danfo-bus`, `keke-napep`) | `public/assets/vehicles/*.glb` | **TRC Danfo**, **JAPA** | 3 GLBs (19 total used in Danfo) |
| **Rigged PBR Nigerian Ara3D Avatars** | `public/assets/avatars/glb/*.glb` | **WHOT Arena**, **TRC Danfo**, **JAPA** | 10 rigged GLBs |
| **Full-Rig Ara3D Adults (69–70 bones)** | `public/japa/runtime/global/characters/ara_adult_*.glb` | **JAPA**, **TRC Danfo** | 2 rigged GLBs |
| **Active Mixamo 65-Bone Base & Clips** | `public/assets/mixamo/{raw,packs}/**/*.fbx` | **Penalty Clash**, **TRC Danfo** | 27 tracked FBXs (allowlisted in `.gitignore`) |
| **Surulere Nigerian Houses & Road Kit** | `public/assets/world/surulere-runtime/*.glb` | **JAPA**, **TRC Danfo** | 33 converted compact GLBs |
| **Soccer Stadium Shell** | `public/assets/world/sports/soccer-stadium.glb` | **Penalty Clash**, **TRC Danfo** | 1 GLB |

---

## 4. Evidence Chains by Game

Every asset-backed game follows the mandatory evidence chain:

`ASSET FILE → MANIFEST → LOADER → GAME OBJECT → RUNTIME SCENE → BROWSER EVIDENCE`

### 4.1 TRC Danfo
- **Vehicles:** `public/assets/vehicles/{korope-bus,lagos-danfo-bus,keke-napep,city-transit-bus,...}.glb` → `VEHICLE_GLB_CATALOG` (`vehicleModelLibrary.ts`) → `loadVehicleGlbTemplate` (retryable, no permanent null cache, `runtimeAssetHealth` instrumented) → `upgradePlayerVehicleRigWithGlb` / `upgradeTrafficMeshWithGlb` / dealership pedestals (`worldBuilder.ts`) → Active Three.js scene.
- **Characters:** `public/assets/avatars/glb/*.glb` (10) + `public/japa/runtime/global/characters/ara_adult_*.glb` (2) → `TRC_LOCAL_CHARACTER_POOL` (`trcLocalCharacterLibrary.ts`) → `SkeletonUtils.clone` + `AnimationMixer` (seated upper-body composition, `__trcCharacterRoot = true`) → `LagosEngineController.ts` (driver, conductor, mechanics, traders) & `trafficAndPedestrians.ts` (commuters, seated passengers, Agbero, LASTMA).
- **World Props & Surulere Buildings:** `public/assets/world/{fuel,industrial,workshops,street,sports,surulere-runtime}/*.glb` + `public/assets/houses/*.glb` + `public/assets/characters/static/*.glb` (static decorative fillers only) → `suppliedWorldProps.ts` & `houseModelLibrary.ts`.

### 4.2 JAPA
- **Pedestrians & Fallback Characters:** `TRC_LOCAL_CHARACTER_POOL` (12 git-tracked rigged PBR GLBs) → `pedestrianManager.ts` (parallel immediate local hydration, `SkeletonUtils.clone` reuse, fixed `continue;` despawn loop, no `4/12` software-GL primitive cap) + `araCharacterBridge.ts` (live `ara3d` for player/named NPCs with automatic local rigged GLB fallback).
- **Vehicles:** `veh:lagos_korope_v1` → `/assets/vehicles/korope-bus.glb` (now with dedicated Korope cabin/seat alignment in `vehicles.ts` & `trafficAraSpecs.ts`), `veh:lagos_danfo_v1` → `/assets/vehicles/lagos-danfo-bus.glb`, `veh:lagos_keke_v1` → `/assets/vehicles/keke-napep.glb`; other classes via `araVehicleBridge.ts`.
- **Environment:** 47 Quaternius/Mint/Downtown GLBs (`JAPA_GLB_ASSETS`) + 24 tracked Surulere runtime GLBs (`LAGOS_HERITAGE` in `heritageMeshes.ts`).

### 4.3 Penalty Clash
- **Base Character & Clips:** `public/assets/mixamo/raw/Idle Transition (1).fbx` (now git-tracked via `.gitignore` allowlist, 65 `mixamorig` bones) + 13 tracked Mixamo locomotion/gesture FBXs + 7 tracked soccer motion FBXs (`public/assets/trc-penalty-clash/motions/*.fbx`) → `MixamoAssetManifest.ts` → `CharacterLoader.ts` → `ShooterCharacter.ts` & `GoalkeeperCharacter.ts` (anatomical vertex-colored kits, explicit failure diagnostics).
- **Stadium:** `public/assets/world/sports/soccer-stadium.glb` → `StadiumBuilder.ts` (retryable cache + telemetry).
- **Modes:** Primary `/penalty-clash/*` always uses 3D WebGL (`PenaltyClashVisual`, with `lowData` reducing AA/bloom/shadow cost while remaining 3D). Legacy `PenaltyClashStage.tsx` (2D SVG / button grid) only renders legacy Arena rounds lacking `penaltyShootout`.

### 4.4 Lagos Property Tycoon (Missing Assets Disclosure)
- **Present & Validated:** Godot 4.3 export (`public/games/lagos-property-tycoon/index.{pck,wasm,html,js}` matching `export-manifest.json`), 22 `build_binary_assets.py` low-poly GLBs, 10 synthesized WAVs (filenames reconciled in `clients/lagos-property-tycoon/docs/assets/ASSET_INVENTORY.md`).
- **Missing (`PENDING_DOWNLOAD`):** All 13 Ara3DGen rigged character packs in `clients/lagos-property-tycoon/docs/assets/ARA3DGEN_CHARACTER_MANIFEST.json` (`ara3d_tycoon_tunde`, `ara3d_exec_amaka`, `ara3d_tech_chidi`, `ara3d_socialite_folake`, `ara3d_merchant_musa`, `ara3d_architect_zainab`, `ara3d_npc_omo_onile`, `ara3d_npc_agbero`, `ara3d_npc_danfo_conductor`, `ara3d_npc_police_officer`, `ara3d_npc_prison_warden`, `ara3d_npc_construction_worker`, `ara3d_npc_family_owambe_crowd`) do not exist in the repository; pawns continue to render as procedural `CylinderMesh` until downloaded and re-exported with Godot 4.3.

### 4.5 Other Games
- **TRC Chase:** 5/5 JPEGs in `public/chase/` wired via `src/games/trc-arena-chase/components/assetMap.ts` + procedural Web Audio.
- **Quiz Show / Quiz Arena:** 6 WebP avatars + 1 WebP backdrop + `studio_theme.mp3` + 3 OFL fonts in `public/quiz-show/` + intentionally procedural `StudioBackdrop3D.ts`. Fixture JSON paths updated from `.jpg` to `/quiz-show/avatars/*.webp`.
- **TRC Raffle Studio:** Web `/raffle` uses verified 2D Canvas `BroadcastWheel` (`public/broadcast-wheel/`). Standalone Godot 4 project `clients/trc-raffle-platform/` holds 4 validated GLBs (`trc_host.glb`, `broadcast_stage.glb`, `vip_lounge.glb`, `trc_raffle_wheel.glb`), 15 audio/VO clips, and 2 textures; not yet exported to web PCK.
- **Ludo 3D, Drop Zone, Scrabble, Checkers:** Explicitly classified as `intentionally_procedural` for geometry (Ludo also includes verified Godot PCK + 9 audio + 2 avatar PNGs + OFL fonts); excluded from false-positive missing-GLB failures in CI.

---

## 5. License Status Summary

Per TRC owner confirmation, all assets currently tracked in the repository are recorded as `LICENSE_VERIFIED` (or `INTERNAL_ORIGINAL` for code-generated geometry/audio). Genuinely absent third-party packs (Lagos Property Tycoon's 13 Ara3DGen character packs) remain `PENDING_DOWNLOAD`.
