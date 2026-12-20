# TRC Character Consistency & Asset Fallback Standard

**Canonical role manifests:** `TRC_CHARACTER_ROLE_MANIFESTS` in [`src/lib/assets/gameAssetRegistry.ts`](../../src/lib/assets/gameAssetRegistry.ts)  
**Shared character loader:** [`src/lib/assets/trcLocalCharacterLibrary.ts`](../../src/lib/assets/trcLocalCharacterLibrary.ts)  
**Runtime telemetry:** [`src/lib/assets/runtimeAssetHealth.ts`](../../src/lib/assets/runtimeAssetHealth.ts)

---

## 1. Visual & Rigging Quality Standard

Different TRC games have different art directions (Lagos driving simulator, 18+ Lagos/diaspora life simulator, broadcast football shootout, tabletop Nigerian Whot lounge, TV quiz studios), so games do **not** have to share identical models. However, every visible 3D human character in production MUST satisfy:

1. **Human anatomy & silhouette:** Realistic or intentionally stylised human proportions, recognizable head/face/hair silhouette, distinct articulated limbs — **never** primitive cylinder/box/sphere mannequins or faceless 2-tone plastic dummies as the final production render.
2. **PBR materials & cultural authenticity:** Complete skin, eye, hair, and clothing textures/materials (zero missing textures or untextured flat placeholders). Lagos/Nigerian street and lounge experiences prioritize culturally authentic Yoruba, Igbo, Hausa, and modern Nigerian character attire.
3. **Proper scale & grounding:** Characters normalized to realistic adult heights (`1.68m – 1.82m`), feet grounded cleanly at `y = 0` (`min.y === 0`), no floating, no sinking, no roof clipping inside vehicles.
4. **Validated skeleton & animations:** Skinned meshes (`skinnedMeshCount >= 1`) driven by compatible rigs (`ara_game_lite_29`, `ara_mixamo_69`, or `mixamo_65` with `mixamorig` prefix). Incompatible skeletons MUST NEVER be bound to unrigged static meshes (`public/assets/characters/static/*.glb` remain strictly decorative static fillers).
5. **Seated & vehicle attachment discipline:** Seated drivers and passengers use seated lower-body track locking (`Sit idle (chair)` + upper-body gestures) and are tagged `userData.__trcCharacterRoot = true` so vehicle GLB upgrades never hide them.
6. **Distinct NPC roles:** The player's identity/avatar may stay consistent across avatar-aware TRC games, while NPC populations (passengers, conductors, traders, mechanics, traffic officials, footballers, goalkeepers, hosts) use role-appropriate varied models rather than cloning one identical mesh.

---

## 2. Asset Load Failure & Fallback Policy

### Strict Anti-Silent-Failure Rules
Across every asset-backed TRC game:
- **Never permanently cache a rejected load (`Promise<null>`)** — always evict failed cache entries so transient network errors can recover on retry.
- **Never silently catch mandatory model-load errors** — always log asset ID, URL, HTTP status, and parser error, and emit a structured record to `runtimeAssetHealth`.
- **Never treat a degenerate/empty model (`meshCount === 0`, `vertexCount === 0`, or zero bounding box) as loaded.**
- **Never claim in UI or manifests that an asset is `loaded_validated` when the runtime fell back to a procedural rig.**

### Approved Fallback Hierarchy
1. **Primary approved asset** (e.g., `korope-bus.glb`, `TRC_LOCAL_CHARACTER_POOL` Nigerian GLBs, `Idle Transition (1).fbx` + 7 soccer motions).
2. **Approved lower-detail / LOD variant** of the same identity (preserving recognizable vehicle silhouette or human anatomy).
3. **Approved visually equivalent alternative** (e.g., peer character from `TRC_LOCAL_CHARACTER_POOL`, or `ara3d` van/danfo fallback) — explicitly flagged `status: 'fallback'` with `fallbackUsed` in `runtimeAssetHealth`.
4. **Clear branded loading/unavailable presentation** (never presenting a crude rectangular box as a Lagos Korope or a primitive sphere/box rig as the finished street pedestrian experience).

### Low-Performance & Software WebGL Devices
- Preserve asset identity: reduce crowd density, shadow map resolution, or post-processing bloom rather than downgrading a Korope to a rectangular box or downgrading visible commuters to primitive cylinders/boxes.
- Use `SkeletonUtils.clone` template caching so 12+ visible pedestrians share parsed GPU buffers cheaply without external CDN waits.

---

## 3. Character Role Manifest Summary

| Game | Role | Primary Approved Assets | Rig / Skeleton | Runtime Consumer |
|---|---|---|---|---|
| **TRC Danfo** | Player Driver, Conductor, Commuters, Passengers, Traders, Mechanics, Agbero/LASTMA | 12 git-tracked PBR Nigerian/Ara3D GLBs (`TRC_LOCAL_CHARACTER_POOL`) | `ara_game_lite_29` / `ara_mixamo_69` | `LagosEngineController.ts`, `trafficAndPedestrians.ts` via `trcLocalCharacterLibrary.ts` |
| **JAPA** | Street Pedestrians | 12 git-tracked PBR Nigerian/Ara3D GLBs (`TRC_LOCAL_CHARACTER_POOL`, instant local clones) | `ara_game_lite_29` / `ara_mixamo_69` | `pedestrianManager.ts` |
| **JAPA** | Player & Named District NPCs | Live `ara3d` customized rig with automatic local `TRC_LOCAL_CHARACTER_POOL` rigged GLB fallback | `ara3d` / `ara_mixamo_69` / `ara_game_lite_29` | `araCharacterBridge.ts`, `JapaEngine.ts` |
| **Penalty Clash** | Shooter & Goalkeeper | `/assets/mixamo/raw/Idle Transition (1).fbx` + 7 soccer motion FBXs + 13 Mixamo locomotion/gesture FBXs | `mixamo_65` (`mixamorig`) | `CharacterLoader.ts`, `ShooterCharacter.ts`, `GoalkeeperCharacter.ts` |
| **WHOT Arena** | Table Players | 10 git-tracked Nigerian Ara3D GLBs (`/assets/avatars/glb/*.glb`) | `ara_game_lite_29` | `avatarRig3D.ts` |
| **Lagos Property Tycoon** | Investors & Lagos NPCs | 13 Ara3DGen packs (`PENDING_DOWNLOAD`; documented `CylinderMesh` pawns until imported) | Pending Godot import | `lagos_board_controller.gd` |
| **TRC Chase** | Host, Chaser, Contestants | 5 raster JPEGs (`/chase/*.jpg`) | 2D broadcast portraits | `src/games/trc-arena-chase/components/assetMap.ts` |
| **Quiz Show** | Host & 5 Contestants | 6 WebP portraits (`/quiz-show/avatars/*.webp`) | 2D broadcast portraits | `quiz-show-studio-adapter.ts` |
| **TRC Raffle Studio** | 3D Broadcast Host (Godot) | `clients/trc-raffle-platform/assets/3d/hosts/trc_host.glb` (standalone Godot client) | Node-articulated (`HostTorso`, `HostHead`, `HostArm_L/R`) | `character_controller.gd` |
