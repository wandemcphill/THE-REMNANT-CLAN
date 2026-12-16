# JAPA — Build Status & Cursor/Grok Handoff Report

**Game:** JAPA — The Living Human World  
**Host Platform:** The Remnant Clan (TRC)  
**Module Entry Point:** `src/japa/JapaWorldModule.tsx` (`<JapaWorldModule hostAdapter={...} />`)  
**Module Version:** `0.4.0-ara3d-full-suite` (with Mint 3D + Quaternius CC0 world & interior asset upgrades)  
**Active Milestone:** **Phase 0 & Phase 1 Complete — Ready for Grok/Cursor TRC Integration**  
**Last Updated:** 2026-12-15

---

## 1. Phase-by-Phase Roadmap Status

| Phase | Scope | Status | Notes |
| --- | --- | --- | --- |
| **Phase 0** | TRC module foundation & technical proof | **PASS (Ready for TRC Mount)** | Isolated `<JapaWorldModule />`, `JapaHostAdapter` boundary, Ara 3D rigged humanoids, local-only dev save/load clearly labelled, zero TRC auth/wallet mutation. |
| **Phase 1** | Multi-city starting world & living districts | **PASS (Ready for TRC Integration)** | Lagos, London, and Atlanta selectable as starting cities (`tokyo` gated `coming_soon`); distinct districts with Quaternius + Mint 3D CC0 architecture/trees/street props; enterable furnished Residence, Café, and Office interiors; drivable city vehicles with distinct physics; wandering sidewalk pedestrians + scheduled World Characters; dynamic weather/fog/time-of-day presets; cross-city travel flow. |
| **Phase 2** | Daily life, health & physical development | **NOT STARTED** | Waiting on Grok's authoritative contracts for hunger, hydration, sleep, hygiene, fitness, nutrition, and city-specific food/gym actions. |
| **Phase 3** | Identity, education & career | **NOT STARTED** | Waiting on Grok's biography, timeline, school/exam, and employment contracts. |
| **Phase 4** | Relationships, family & emotional life | **NOT STARTED** | Waiting on Grok's relationship state, consent/boundary, and memory contracts. |
| **Phase 5** | Phone, social discovery & multiplayer districts | **NOT STARTED** | Waiting on TRC/Grok multiplayer networking, presence, and in-game phone backend contracts. |
| **Phase 6** | Shared social life & economy presentation | **NOT STARTED** | Waiting on owner-approved JAPA currency model and Grok's authoritative ledger contracts. |
| **Phase 7** | Business, wealth, property, travel & migration | **NOT STARTED** | Waiting on Grok's housing, business, remittance, and jurisdiction-rule contracts. |
| **Phase 8** | Betrayal, intrigue, crime, safety & permanent consequences | **NOT STARTED** | Waiting on Grok's canonical event/legal/death contracts. |
| **Phase 9** | Global society, advanced World Characters & legacy | **NOT STARTED** | Waiting on owner-approved roster expansion and offline fidelity contracts. |

---

## 2. TRC Integration & Handoff Contract for Grok

### Mount Point & Boundary
- **Component:** `JapaWorldModule` in `src/japa/JapaWorldModule.tsx`
- **Prop:** `hostAdapter?: JapaHostAdapter` (defined in `src/japa/contracts/types.ts`)
- **Current Fallback:** `LocalDevHostAdapter` (`src/japa/contracts/localHostAdapter.ts`, `mode: 'dev_local_adapter'`), which stores state in `localStorage` keys `japa_trc_dev_save_v1` and `japa_trc_dev_events_v1`.
- **What Grok Replaces:** Pass a TRC-backed implementation of `JapaHostAdapter` with `mode: 'trc_authoritative'`:
  - `getAuthenticatedIdentity()` — bind authenticated TRC session user to canonical JAPA character ID.
  - `loadPlayerState()` / `savePlayerState(state)` — persist `PlayerSaveState` to TRC/JAPA backend instead of `localStorage`.
  - `recordInteraction(event)` — submit typed `JapaInteractionEvent` payloads to authoritative server endpoints.
  - `getRecentEvents()` — return validated recent interaction history.
  - `requestCityTravel(fromCity, toCity)` — enforce authoritative travel/availability rules.
- **Economy & Auth Isolation:** Strictly isolated. Zero TRC Coin, TRC wallet, raffle, payment rail, or standalone login/signup systems exist in this module.

### Runtime & Technical Compatibility Manifest
- **Framework:** React 19 + TypeScript + Vite 8 (`vite.config.ts`) + Tailwind CSS 4
- **3D Renderer:** Three.js `0.187.0` WebGL2 (`THREE.ACESFilmicToneMapping`, `THREE.PCFShadowMap`, `RoomEnvironment` PMREM IBL, automatic software WebGL fallback pacing)
- **Character & Vehicle Pipeline:** `ara3d@0.29.0` runtime GLB generator (MIT runtime + CC0 MakeHuman meshes + CMU mocap) with instant procedural fallback rigs
- **Coordinate System:** Right-handed Y-up, `1 unit = 1 meter`, `-Z` North; all character, vehicle, building, and prop pivots normalized to bottom-center (`y = 0` flush with ground)
- **Shared-VRAM Disposal Contract:** Cached GLB clones from `src/japa/world/assetModelLoader.ts` are tagged `userData.sharedAssetMesh = true`; scene disposal (`district.dispose()`, `interior.dispose()`) skips shared meshes so city travel and interior transitions never dispose cached GPU buffers.

---

## 3. Scenes, Cities & Navigation

| City ID | District ID | Display Name | Availability | Enterable Interiors | Vehicles |
| --- | --- | --- | --- | --- | --- |
| `lagos` | `lagos_vi_waterfront` | Lagos — Victoria Island Crescent | `available` | `lagos_res_01` (Residence), `lagos_cafe_01` (Café), `lagos_office_01` (Office) | Executive City Sedan, Lagos Danfo Commuter, Lagos Keke Napep |
| `london` | `london_shoreditch_terrace` | London — Redchurch Terrace | `available` | `london_res_01` (Residence), `london_cafe_01` (Café), `london_office_01` (Office) | London Black Cab, Route 38 Red Bus, Shoreditch Courier Bike |
| `atlanta` | `atlanta_midtown_peachtree` | Atlanta — Peachtree Midtown | `available` | `atlanta_res_01` (Residence), `atlanta_cafe_01` (Café), `atlanta_office_01` (Office) | Piedmont Crossover SUV, Midtown Muscle Coupe, Peachtree Sport Cruiser |
| `tokyo` | `tokyo_shibuya_pending` | Tokyo — Daikanyama (Scheduled) | `coming_soon` | Gated (not playable) | None |

**URL Launch Shortcuts (Dev Preview):**
- `/` — Title screen with city selector (`lagos`, `london`, `atlanta`)
- `/?autostart=1&city=lagos` (or `london` / `atlanta`) — Skip title screen directly into selected city

---

## 4. Controls & Implemented Interactions

### Input Map
- `W A S D` / Arrow Keys: Walk / Steer & Drive (`Shift` to sprint on foot)
- `E`: Context-sensitive primary interaction (enter/exit building, enter/exit vehicle, sit, sleep, use appliance, order at counter, use desk, greet NPC/pedestrian)
- `V`: Cycle camera (`third_person` -> `close_up` -> `overhead`)
- Pointer drag on canvas: Orbit camera
- `C`: Open Character panel (18 Ara 3D presets, custom `ara3dgen.com` URL/seed, 11 carried props, 7 facial expressions, 9 street emotes)
- `L`: Open Environment panel (Dawn / Midday / Golden Hour / Midnight presets, continuous time-of-day slider, Rain toggle, Atmospheric Fog toggle)
- `T`: Open Cities travel modal
- `H`: Toggle bottom quick-control dock
- `M`: Mute/unmute procedural Web Audio
- `Esc` / `P`: Pause menu (Save, Travel, Reset Position, Recent Event Log)

### Interaction Identifiers & Implementation Status

| Interaction Pattern | Status | Notes |
| --- | --- | --- |
| `japa:{cityId}:{buildingId}:door_enter` / `:door_exit` | **FUNCTIONAL (Local Save)** | Streams furnished interior on demand; hides district outdoors; protects camera from wall/awning clipping. |
| `japa:{cityId}:{vehicleId}:enter` | **FUNCTIONAL** | Distinct handling profiles (`city_sedan`, `transit_bus`, `urban_suv`, `keke_tricycle`, `dispatch_motorcycle`), wheel spin, suspension tilt, collision, seated visible driver. |
| `japa:{cityId}:{buildingId}:sofa_01:sit`, `:bench_*:sit`, `:table_*:sit` | **FUNCTIONAL** | Snaps character to seated pose and facing angle. |
| `japa:{cityId}:{buildingId}:bed_01:sleep` | **FUNCTIONAL** | Rest animation inside Residence. |
| `japa:{cityId}:{buildingId}:kitchen_stove:use` | **FUNCTIONAL (Visual / Event Logged)** | Logs event via `JapaHostAdapter`; Phase 2 will hook nutrition/hunger. |
| `japa:{cityId}:{buildingId}:shop_counter:order` | **LOCAL-ONLY / EVENT LOGGED** | Logs request via `JapaHostAdapter`; no local wallet mutation. |
| `japa:{cityId}:{buildingId}:desk_*:work` | **LOCAL-ONLY / EVENT LOGGED** | Seated workstation pose + event log; Phase 3 will hook employment shifts. |
| `japa:{cityId}:{characterId}:greet` | **FUNCTIONAL (Local Dialogue)** | Triggers handshake/wave animations on player and NPCs/pedestrians. |
| `japa:travel:{fromCity}_to_{toCity}` | **LOCAL-ONLY (Adapter Ready)** | Unloads old district cleanly, loads destination city, persists via `JapaHostAdapter`. |

---

## 5. Asset Inventory & Licensing / Provenance

| Source | Format & Location | Count | License / Provenance | Usage |
| --- | --- | --- | --- | --- |
| **Ara 3D Gen (`ara3d@0.29.0`)** | Runtime GLB (`src/japa/world/araCharacterBridge.ts`, `araVehicleBridge.ts`) | 18 player presets, 12 city NPCs, featured sidewalk pedestrians, 9 city vehicles | MIT runtime (`ara3d`) + CC0 MakeHuman character meshes + CMU mocap clips (`ara3dgen.com`) | Rigged humans with expressions, carried props (`head_load`, `briefcase`, `handbag`, etc.), street emotes, and fitted drivable vehicles. |
| **Quaternius CC0** | Local binary `.glb` in `public/models/quaternius/` | 26 files (~6.4 MB total) | CC0 Public Domain (`quaternius.com` via `trebeljahr/quaternius-showcase`) | Multi-story skyline/backdrop buildings (`Building1_Large`..`4`, `2Story_*`, `3Story_*`, `4Story_*`, `6Story_*`), streetlights, traffic lights, street signs (`Sign_Stop`, `Sign_NoParking`), trees (`PalmTree_1`, `BirchTree_1`, `CommonTree_1`), bushes (`Bush_1`, `BushBerries_1`), interior fridge, bookshelf, chairs, houseplants. |
| **Mint 3D CC0** | Local binary `.glb` in `public/models/mint/` | 17 files (~33 MB total) | CC0 Public Domain (`mint.gg/free-3d-models/`) | Regional trees (`royal-palm-tree`, `alder-tree`, `low-poly-oak-tree`), urban props (`bus-stop-shelter`, `slatted-park-bench`, `low-poly-street-lamp`, `metal-street-trash-can`, `red-fire-hydrant`, `cylindrical-pillar-post-box`, `low-poly-traffic-light`, `concrete-street-planter`), interior hero furniture (`beige-three-seat-sofa`, `double-bed-with-headboard`, `cafe-bistro-table`, `executive-office-desk`, `office-desk-chair`, `areca-palm-in-white-planter`). |
| **Procedural Canvas PBR & Audio** | Runtime generated (`src/japa/world/textures.ts`, `audio.ts`) | N/A | Project original | Asphalt, sidewalk, brick, stucco, tower facade/emissive, wood/tile/slate interior floors, storefront signage, contact shadows, Web Audio engine/ambience. |

---

## 6. Codebase Architecture Map

- `src/japa/JapaWorldModule.tsx` — React host-mountable module boundary & HUD state bridge
- `src/japa/contracts/`
  - `types.ts` — Shared TypeScript interfaces (`JapaHostAdapter`, `PlayerSaveState`, `JapaInteractionEvent`, `CityConfig`, `AssetManifestEntry`, `EngineHudSnapshot`)
  - `cityCatalogue.ts` — Configurable multi-city roster (`CITY_CATALOGUE`), vehicle profiles, Ara 3D preset lists, `JAPA_COMPATIBILITY_MANIFEST`, `JAPA_ASSET_MANIFEST`
  - `localHostAdapter.ts` — `LocalDevHostAdapter` (`localStorage` dev persistence)
- `src/japa/sim/` (Pure, engine-independent, unit-tested simulation logic)
  - `collision.ts` — Circle-vs-AABB collision & bounds clamping
  - `vehiclePhysics.ts` — Distinct vehicle handling physics, steering, braking, reverse, gear/speed helpers
  - `interactionSystem.ts` — Nearest-interactable resolver, time-of-day solar curve, weather/fog/lighting atmosphere calculator
  - `pedestrianCrowd.ts` — Dynamic sidewalk pedestrian spawning, density scaling, crosswalk vehicle-yield safety, wandering AI
  - `*.test.ts` — Automated Node test suites (`simulation.test.ts`, `pedestrianCrowd.test.ts`, `assetModelLoader.test.ts`)
- `src/japa/world/` (Three.js presentation layer)
  - `JapaEngine.ts` — Main WebGL2 renderer, camera controller, input hub, city/interior streaming, animation loop
  - `cityBuilder.ts` — Multi-city district builder + Quaternius/Mint GLB upgrade slots
  - `interiors.ts` — On-demand Residence, Café, and Office interior builder + Mint/Quaternius furniture slots
  - `assetModelLoader.ts` — Cached `GLTFLoader` with pure bottom-center scale normalization & shared-VRAM protection
  - `araCharacterBridge.ts`, `araVehicleBridge.ts`, `humanCharacter.ts`, `vehicles.ts` — Ara 3D Gen & progressive fallback rigs
  - `pedestrianManager.ts` — Sidewalk crowd visual manager & featured Ara 3D crowd hydration
  - `textures.ts`, `audio.ts` — Procedural PBR textures & Web Audio synthesizer
- `src/japa/ui/` — Minimalist HUD overlay, Title screen, Character panel, Environment panel, Cities travel & Pause modals

---

## 7. Verification Commands & Current Results

Run from project root:

```bash
# 1. Dependency check
bun install --frozen-lockfile

# 2. TypeScript check
npm run lint

# 3. Production bundle build
npm run build

# 4. Pure simulation, crowd AI & GLB asset integrity tests (23 tests)
npx tsx --test src/japa/sim/simulation.test.ts src/japa/sim/pedestrianCrowd.test.ts src/japa/sim/assetModelLoader.test.ts
```

**Latest Verified Results:**
- `bun install --frozen-lockfile`: **PASS** (exit code 0)
- `npm run lint` (`tsc --noEmit`): **PASS** (0 errors)
- `npm run build` (`vite build`): **PASS**
- Unit & asset tests: **23 / 23 PASS** (including binary `glTF` header validation for every local `.glb` in `JAPA_GLB_ASSETS`)
- Browser verification (Chromium WebGL2): **PASS** across Lagos, London, Atlanta, Residence, Café, and Office with **0 console errors** and full world model hydration (`38/38` per city).

---

## 8. Known Limitations & Open Dependencies for Grok Before Phase 2

1. **Mint 3D GLB Optimization (Recommended before Mobile Launch):** `public/models/mint/` totals ~33 MB across 17 uncompressed `.glb` files (1.2–3.7 MB each). Grok's asset pipeline can run Draco/meshopt + KTX2/WebP texture compression to cut bundle size by ~70–80% for mobile TRC clients without changing any code paths or asset IDs.
2. **Enterable Building Exteriors:** Backdrop skyline blocks use Quaternius GLBs while the 3 enterable hero storefronts per city use modular architectural shells so doorways, signage, and awnings align precisely with enter/exit colliders. Can be swapped to custom enterable GLBs when supplied by Grok.
3. **Persistence & Travel Authority:** Currently backed by `LocalDevHostAdapter` (`localStorage`). Needs Grok's `trc_authoritative` `JapaHostAdapter` bound to TRC auth and backend storage.
4. **Phase 2 Contracts Needed from Grok:** Typed state/API schemas for daily needs (`hunger`, `hydration`, `sleep`, `energy`, `hygiene`, `fitness`, `health`), city-specific food/gym catalogues, and authoritative action endpoints before Phase 2 UI/3D interactions are implemented.
