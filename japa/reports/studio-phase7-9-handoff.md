# JAPA — Build Status & Cursor/Grok Handoff Report

**Game:** JAPA — The Living Human World  
**Host Platform:** The Remnant Clan (TRC)  
**Module Entry Point:** `src/japa/JapaWorldModule.tsx` (`<JapaWorldModule hostAdapter={...} phase2HostPort={...} phase3HostPort={...} phase4HostPort={...} phase5HostPort={...} phase6HostPort={...} phase7HostPort={...} phase8HostPort={...} phase9HostPort={...} />`)  
**Module Version:** `1.0.0-phase9-complete` (Phases 0–9 complete: living multi-city districts, daily vitals, identity/careers, relationships/emotions/boundaries, in-world phone/discovery/presence, shared events & soft Favor ledger, property/ventures/migration/remittances, civic/safety/ageing/legacy, and settings/telemetry/notices/world-directory/launch-readiness)  
**Active Milestone:** **Phases 0–9 Complete — Ready for Grok/Cursor TRC Authoritative Mount**  
**Last Updated:** 2026-12-16

---

## 1. Phase-by-Phase Roadmap Status

| Phase | Scope | Status | Notes |
| --- | --- | --- | --- |
| **Phase 0** | TRC module foundation & technical proof | **PASS (Ready for TRC Mount)** | Isolated `<JapaWorldModule />`, `JapaHostAdapter` boundary, Ara 3D rigged humanoids, local-only dev save/load clearly labelled, zero TRC auth/wallet mutation. |
| **Phase 1** | Multi-city starting world & living districts | **PASS (Ready for TRC Integration)** | Lagos, London, and Atlanta selectable as starting cities (`tokyo` gated `coming_soon`); distinct districts with Quaternius + Mint 3D CC0 architecture/trees/street props; enterable furnished Residence, Café, and Office interiors; drivable city vehicles with distinct physics; wandering sidewalk pedestrians + scheduled World Characters; dynamic weather/fog/time-of-day presets; cross-city travel flow. |
| **Phase 2** | Daily life, health & physical development | **PASS (Ready for TRC Port Swap)** | Implements Grok's `japa.phase2.vitals.v1` contract (`src/lib/japa/phase2/`): all 7 vitals (`hunger`, `hydration`, `sleep`, `energy`, `hygiene`, `fitness`, `health`), wall-clock decay, revision concurrency + `revision_conflict` retry, idempotency, locomotion walk/sprint modifiers, Vitals HUD (`VitalsHud`), contextual city food & gym menus (`DailyLifeMenuModal`), 3D walk-in shower, fridge, home mat, and city-specific outdoor fitness/park stations in Lagos, London, and Atlanta. Zero currency/wallet fields. |
| **Phase 3** | Identity, education & career | **PASS (Ready for TRC Port Swap)** | Implements Grok's `japa.phase3.identity.v1` contract (`src/lib/japa/phase3/`): adult-only (`>= 18`) biography editor, 8 soft skills (`0–100`), schools/courses/exams/credentials across Lagos/London/Atlanta + global, career job board + apply/accept/resign/work_shift (60s cooldown + soft `careerStanding`), append-only life `timeline`, 3D Campus Course Board & Exam Hall Kiosk, Street Dispatch Stand, Residence Study Desk, Café Barista Station, and Office Training/Studio desks. Zero salary, tuition, wallet, or TRC Coin fields. |
| **Phase 4** | Relationships, family & emotional life | **PASS (Ready for TRC Port Swap)** | Implements `japa.phase4.relationships.v1` (`src/lib/japa/phase4/`): 6 emotions (`connection`, `trust`, `mood`, `stress`, `belonging`, `confidence`), adult-only (`>= 18`) bond list with distinct affinity/trust/compatibility/satisfaction, consent & boundary editor, durable rejection agency, block/report controls, 3D social venue hangouts (Café, Plaza, Residence Lounge), and reverse-chronological memory timeline. |
| **Phase 5** | Phone, social discovery & multiplayer districts | **PASS (Ready for TRC Port Swap)** | Implements `japa.phase5.social.v1` (`src/lib/japa/phase5/`): In-world JAPA Phone (`JapaPhonePanel`) with virtual handle/code only (never real phone numbers), Contacts, Messages/Voice Notes, adult-only (`>= 18`) Discover, Meetups/Invitations, revocable time-limited Location Sharing, Presence status, mute/block/report, and 3D District Plaza Social Board & Presence Lobby Node (`local_predictive` clearly labeled until TRC realtime ships). |
| **Phase 6** | Shared social life & soft Favor ledger | **PASS (Ready for TRC Port Swap)** | Implements `japa.phase6.shared.v1` (`src/lib/japa/phase6/`): Host & attend async-friendly district Shared Events, city-specific Soft Gifts, and immutable **Favor** Ledger (`SharedSocialPanel` + compact HUD counter strictly labeled **Favor** — zero Coin, wallet, raffle, salary, tuition, or shop prices). |
| **Phase 7** | Property, ventures, migration & diaspora remittances | **PASS (Ready for TRC Port Swap)** | Implements `japa.phase7.ventures.v1` (`src/lib/japa/phase7/`): city Property Board (lease/acquire/maintain), Venture Counter (launch/cycles/staff), Travel & Migration Terminal (data-driven jurisdiction tracks + cross-city relocation), Diaspora Remittances & immutable soft Venture Ledger (`Venture Equity` + `Support Units`), cross-phase `context: { careerStanding, credentialIds, favorBalance }`, and 3D east-promenade Venture & Travel Terminal. Zero TRC Coin/wallet/salary/tuition. |
| **Phase 8** | Civic standing, safety, ageing & canonical legacy | **PASS (Ready for TRC Port Swap)** | Implements `japa.phase8.consequences.v1` (`src/lib/japa/phase8/`): Civic Desk, non-graphic Hearing Room (zero money fines), Community Service Board, lawful Safety & Preparedness Kiosk, adult Life-Stage progression + HUD slice, Estate & Legacy Desk, explicit confirmation modal setting `confirmPermanent: true` for Permanent Retirement & Canonical Legacy Archive (irreversible across reload), and 3D west-promenade Civic & Legacy Pavilion. |
| **Phase 9** | Settings, opt-in telemetry, notices, directory & readiness | **PASS (Ready for TRC Port Swap)** | Implements `japa.phase9.production.v1` (`src/lib/japa/phase9/`): live Audio volume/mute, Graphics Quality tier (`low/medium/high`), Accessibility (Reduced Motion, High-Contrast HUD, Large Font), Content Comfort filters, strictly opt-in Telemetry Consent prompt (**default OFF**), District Notice Board, multi-city World-Character Directory (Follow/Meet/Offline Trajectories), validated Feedback Kiosk, Launch-Readiness view, and 3D Notice & Feedback Kiosk. |

---

## 2. TRC Integration & Handoff Contract for Grok

### Mount Point & Boundary
- **Component:** `JapaWorldModule` in `src/japa/JapaWorldModule.tsx`
- **Props:**
  - `hostAdapter?: JapaHostAdapter` (defined in `src/japa/contracts/types.ts`)
  - `phase2HostPort?: JapaPhase2HostPort` (`src/lib/japa/phase2/hostAdapter.ts`, schema `japa.phase2.vitals.v1`)
  - `phase3HostPort?: JapaPhase3HostPort` (`src/lib/japa/phase3/hostAdapter.ts`, schema `japa.phase3.identity.v1`)
  - `phase4HostPort?: JapaPhase4HostPort` (`src/lib/japa/phase4/hostAdapter.ts`, schema `japa.phase4.relationships.v1`)
  - `phase5HostPort?: JapaPhase5HostPort` (`src/lib/japa/phase5/hostAdapter.ts`, schema `japa.phase5.social.v1`)
  - `phase6HostPort?: JapaPhase6HostPort` (`src/lib/japa/phase6/hostAdapter.ts`, schema `japa.phase6.shared.v1`)
  - `phase7HostPort?: JapaPhase7HostPort` (`src/lib/japa/phase7/hostAdapter.ts`, schema `japa.phase7.ventures.v1`)
  - `phase8HostPort?: JapaPhase8HostPort` (`src/lib/japa/phase8/hostAdapter.ts`, schema `japa.phase8.consequences.v1`)
  - `phase9HostPort?: JapaPhase9HostPort` (`src/lib/japa/phase9/hostAdapter.ts`, schema `japa.phase9.production.v1`)
- **Current Fallbacks:**
  - `LocalDevHostAdapter` (`localStorage`: `japa_trc_dev_save_v1`, `japa_trc_dev_events_v1`).
  - `LocalPredictivePhase2HostPort` (`localStorage`: `japa_trc_dev_phase2_vitals_v1`).
  - `LocalPredictivePhase3HostPort` (`localStorage`: `japa_trc_dev_phase3_identity_v1`).
  - `LocalPredictivePhase4HostPort` (`localStorage`: `japa_trc_dev_phase4_relationships_v1`).
  - `LocalPredictivePhase5HostPort` (`localStorage`: `japa_trc_dev_phase5_social_v1`).
  - `LocalPredictivePhase6HostPort` (`localStorage`: `japa_trc_dev_phase6_shared_v1`).
  - `LocalPredictivePhase7HostPort` (`localStorage`: `japa_trc_dev_phase7_ventures_v1`).
  - `LocalPredictivePhase8HostPort` (`localStorage`: `japa_trc_dev_phase8_consequences_v1`).
  - `LocalPredictivePhase9HostPort` (`localStorage`: `japa_trc_dev_phase9_production_v1`).
- **What Grok Replaces:** Pass TRC-backed implementations of `JapaHostAdapter` and `phase2HostPort`..`phase9HostPort` mirroring into `saveBlob` (`phase7Ventures`, `phase8Consequences`, `phase9Production`) with `authorityMode: 'trc_authoritative'`. On Phase 7 requests, Studio passes `context: { careerStanding, credentialIds, favorBalance }`; TRC re-derives these server-side.
- **Economy, Safety & Privacy Isolation:** Strictly isolated. Zero TRC Coin, TRC wallet, salary, tuition, prices, money fines, raffle, payment rail, real telephone numbers, weapon guidance, or standalone login/signup systems exist in this module. Soft ledgers strictly use `Favor`, `Venture Equity`, and `Support Units`. Telemetry consent defaults strictly to **OFF**.

### Runtime & Technical Compatibility Manifest
- **Framework:** React 19 + TypeScript + Vite 8 (`vite.config.ts`) + Tailwind CSS 4
- **3D Renderer:** Three.js `0.187.0` WebGL2 (`THREE.ACESFilmicToneMapping`, `THREE.PCFShadowMap`, `RoomEnvironment` PMREM IBL, automatic software WebGL fallback pacing)
- **Character & Vehicle Pipeline:** `ara3d@0.29.0` runtime GLB generator (MIT runtime + CC0 MakeHuman meshes + CMU mocap) with instant procedural fallback rigs; both parked/drivable vehicles and ambient circulating traffic share a concurrency-capped (`max 2` hardware / `1` software WebGL) Ara vehicle prototype cache (`src/japa/world/araVehicleBridge.ts`, `src/japa/sim/trafficAraSpecs.ts`) that builds each unique `(vehicle, body, colour, accent, livery, variant)` spec once and clones it per vehicle
- **Coordinate System:** Right-handed Y-up, `1 unit = 1 meter`, `-Z` North; all character, vehicle, building, and prop pivots normalized to bottom-center (`y = 0` flush with ground)
- **Shared-VRAM Disposal Contract:** Cached GLB clones from `src/japa/world/assetModelLoader.ts` and cached Ara 3D vehicle clones from `src/japa/world/araVehicleBridge.ts` are tagged `userData.sharedAssetMesh = true` with detach-only clone `dispose()`; scene disposal (`district.dispose()`, `interior.dispose()`, `trafficManager.dispose()`) skips shared meshes so vehicle despawns, city travel, and interior transitions never dispose cached GPU buffers.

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
- `N`: Toggle Daily Vitals HUD (`VitalsHud`)
- `J`: Open Identity, Education & Career Hub (`IdentityCareerPanel`)
- `B`: Open Relationships, Emotions & Boundaries Hub (`RelationshipsPanel`)
- `K`: Open In-World JAPA Phone (`JapaPhonePanel`)
- `G`: Open Shared Events, Soft Gifts & Favor Ledger (`SharedSocialPanel`)
- `U`: Open Property, Ventures & Migration Terminal (`VenturesPanel`)
- `I`: Open Civic Standing, Safety & Legacy Desk (`ConsequencesPanel`)
- `O`: Open Settings, Notices, World Directory & Launch Readiness (`ProductionPanel`)
- `C`: Open Character panel (18 Ara 3D presets, custom `ara3dgen.com` URL/seed, 11 carried props, 7 facial expressions, 9 street emotes)
- `L`: Open Environment panel (Dawn / Midday / Golden Hour / Midnight presets, continuous time-of-day slider, Rain toggle, Atmospheric Fog toggle)
- `T`: Open Cities travel modal
- `H`: Toggle bottom quick-control dock
- `M`: Mute/unmute procedural Web Audio
- `Esc` / `P`: Close active Phase 2–9 panel (if open), or toggle Pause menu

### Interaction Identifiers & Implementation Status

| Interaction Pattern | Status | Notes |
| --- | --- | --- |
| `japa:{cityId}:{buildingId}:door_enter` / `:door_exit` | **FUNCTIONAL (Local Save)** | Streams furnished interior on demand; hides district outdoors; protects camera from wall/awning clipping. |
| `japa:{cityId}:{vehicleId}:enter` | **FUNCTIONAL** | Distinct handling profiles (`city_sedan`, `transit_bus`, `urban_suv`, `keke_tricycle`, `dispatch_motorcycle`), wheel spin, suspension tilt, collision, seated visible driver. |
| `japa:{cityId}:{buildingId}:sofa_01:sit`, `:bench_*:sit`, `:table_*:sit` | **FUNCTIONAL (Phase 2 Rest)** | Snaps character to seated pose; displays `Rest (+Energy)` action wired to Phase 2 `rest` action. |
| `japa:{cityId}:{buildingId}:bed_01:sleep` | **FUNCTIONAL (Phase 2 Sleep)** | Sleep pose + restores Sleep, Energy, and Health via `JapaPhase2HostPort`. |
| `japa:{cityId}:{buildingId}:bathroom_shower:use` | **FUNCTIONAL (Phase 2 Hygiene)** | Residence walk-in glass shower; restores Hygiene and applies `Refreshed` effect. |
| `japa:{cityId}:{buildingId}:kitchen_stove:use` / `:fridge:take` | **FUNCTIONAL (Phase 2 Home Food)** | Opens contextual home stove / fridge menu (`food.global.*`) for cooking, leftovers, and filtered water. |
| `japa:{cityId}:{buildingId}:shop_counter:order` | **FUNCTIONAL (Phase 2 City Café)** | Opens city-specific Café menu; zero prices/wallet mutation. |
| `japa:{cityId}:{buildingId}:home_mat:use` | **FUNCTIONAL (Phase 2 Home Exercise)** | Residence exercise mat & dumbbells; opens mobility/stretch/conditioning menu. |
| `japa:{cityId}:{districtId}:gym_station:use` / `:park_circuit:use` | **FUNCTIONAL (Phase 2 Outdoor Fitness)** | City-specific outdoor stations in Lagos, London, and Atlanta. |
| `japa:{cityId}:{districtId}:school_board:enroll` / `:exam_hall:sit` | **FUNCTIONAL (Phase 3 Campus Kiosk)** | District course board & accredited exam terminal; opens Education tab for enrollment, study, exams & credentials. |
| `japa:{cityId}:{buildingId}:school_desk:study` / `:office_training:study` | **FUNCTIONAL (Phase 3 Study)** | Residence study desk & Office training terminal; executes `study_session` advancing coursework and soft skills. |
| `japa:{cityId}:{buildingId}:office_desk:work` / `:studio_desk:work` / `:cafe_counter:shift` / `:street_dispatch:shift` | **FUNCTIONAL (Phase 3 Career Shifts)** | Executes `work_shift` (60s cooldown, soft `careerStanding` + skill gains) when employed, or opens Career browse when unemployed. |
| `japa:{cityId}:{districtId}:plaza_board:open` / `:lobby_node:checkin` | **FUNCTIONAL (Phase 5 Plaza Board & Lobby)** | 3D District Plaza Social Board & Presence Lobby Node on the west promenade; opens Phone Discover or checks into the local predictive lobby node. |
| `japa:{cityId}:{venueId}:social_venue:hangout` | **FUNCTIONAL (Phase 4 Social Venues)** | Social meetup anchors at Café Social Table, Plaza Promenade, and Residence Sitting Lounge; opens Social Venues tab for adult bond hangouts & memories. |
| `japa:{cityId}:{characterId}:greet` | **FUNCTIONAL (Phase 4 Memory Log)** | Triggers handshake/wave animations and logs Phase 4 greeting memory for adult bonds. |
| `japa:{cityId}:{districtId}:ventures:property_board` / `:venture_counter` / `:travel_terminal` | **FUNCTIONAL (Phase 7 Terminal)** | 3D east-promenade Venture & Travel Terminal; opens Property Board, Venture Counter, Migration Permits & Diaspora Remittances with live Phase 3/6 cross-phase context. |
| `japa:{cityId}:{districtId}:consequences:civic_desk` / `:safety_kiosk` / `:legacy_desk` | **FUNCTIONAL (Phase 8 Pavilion)** | 3D west-promenade Civic & Legacy Pavilion; opens Civic Desk, Hearing Room, Service Board, Safety Kiosk & Legacy Desk (`confirmPermanent: true` modal). |
| `japa:{cityId}:{districtId}:production:notice_board` / `:feedback_kiosk` | **FUNCTIONAL (Phase 9 Kiosk)** | 3D east-promenade Notice & Feedback Kiosk; opens District Notices, World-Character Directory, Feedback Kiosk & Launch Readiness. |
| `japa:travel:{fromCity}_to_{toCity}` | **LOCAL-ONLY (Adapter Ready)** | Unloads old district cleanly, loads destination city, persists via `JapaHostAdapter`. |

---

## 5. Asset Inventory & Licensing / Provenance

| Source | Format & Location | Count | License / Provenance | Usage |
| --- | --- | --- | --- | --- |
| **Ara 3D Gen (`ara3d@0.29.0`)** | Runtime GLB (`src/japa/world/araCharacterBridge.ts`, `araVehicleBridge.ts`) | 18 player presets, 12 city NPCs, featured sidewalk pedestrians, 9 drivable city vehicles + cached ambient traffic fleets (danfo, bus, keke, saloon, SUV, muscle, sedan) | MIT runtime (`ara3d`) + CC0 MakeHuman character meshes + CMU mocap clips (`ara3dgen.com`) | Rigged humans with expressions, carried props (`head_load`, `briefcase`, `handbag`, etc.), street emotes, and fitted drivable + circulating ambient vehicles. |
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
  - `trafficCirculation.ts`, `trafficAraSpecs.ts` — Multi-city ambient traffic lane circulation, intersection signal timing, asset-derived vehicle handling profiles, drivable-equivalent Ara vehicle spec mapping, and concurrency-capped prototype cache
  - `weatherCycle.ts`, `minimapProjection.ts`, `questDispatch.ts` — Real-time day/night & regional weather profiles (Lagos tropical rainstorm, London fog, Atlanta heat haze), HUD minimap projection, and TRC storyline dispatch state
  - `*.test.ts` — Automated Node test suites (`simulation.test.ts`, `pedestrianCrowd.test.ts`, `trafficCirculation.test.ts`, `trafficAraVehicles.test.ts`, `weatherCycle.test.ts`, `minimapProjection.test.ts`, `questDispatch.test.ts`, `assetModelLoader.test.ts`)
- `src/japa/world/` (Three.js presentation layer)
  - `JapaEngine.ts` — Main WebGL2 renderer, camera controller, input hub, city/interior streaming, animation loop
  - `cityBuilder.ts` — Multi-city district builder + Quaternius/Mint GLB upgrade slots
  - `interiors.ts` — On-demand Residence, Café, and Office interior builder + Mint/Quaternius furniture slots
  - `assetModelLoader.ts` — Cached `GLTFLoader` with pure bottom-center scale normalization & shared-VRAM protection
  - `araCharacterBridge.ts`, `araVehicleBridge.ts`, `humanCharacter.ts`, `vehicles.ts` — Ara 3D Gen & progressive fallback rigs, plus shared concurrency-capped Ara vehicle prototype cache & non-destructive cloning
  - `pedestrianManager.ts`, `trafficManager.ts` — Sidewalk crowd visual manager & ambient traffic manager with instant procedural fallback rigs upgraded to cached Ara 3D vehicle clones
  - `textures.ts`, `audio.ts` — Procedural PBR textures & Web Audio synthesizer
- `src/lib/japa/phase2/` (Drop-in TRC Phase 2 vitals & daily-life contract package — schema `japa.phase2.vitals.v1`)
  - `types.ts` — `VitalState`, `VitalMap`, `deriveLocomotionModifiers`, `DailyLifeActionRequest`, `DailyLifeActionResult`, `Phase2HudVitalsSlice`
  - `catalogues.ts` — City-specific & global food/drink/gym catalogues (zero currency fields)
  - `decay.ts` — Pure wall-clock vital decay & effect pruning
  - `applyAction.ts` — `applyDailyLifeActionLocal` (optimistic revision checks, idempotency, cooldowns, energy gates, conditioning progress)
  - `hostAdapter.ts` — `JapaPhase2HostPort` interface, `PHASE2_INTERACTION_IDS`, `LocalPredictivePhase2HostPort`
  - `phase2.test.ts` — Unit test suite covering decay, locomotion modifiers, catalogues, and action application
- `src/lib/japa/phase3/` (Drop-in TRC Phase 3 identity, education & career package — schema `japa.phase3.identity.v1`)
  - `types.ts` — `IdentityState`, `BiographyProfile`, `EducationProgress`, `EmploymentProgress`, `CareerSkillMap`, `TimelineEvent`, `Phase3ActionRequest`, `Phase3ActionResult`, `Phase3HudIdentitySlice`
  - `catalogues.ts` — Frozen schools, courses, exams, credentials, and jobs for Lagos, London, Atlanta, and global tracks (zero pay/tuition/wallet fields)
  - `applyAction.ts` — `applyPhase3ActionLocal` (adult age >= 18 guard, revision checks, idempotency, study/exam/credential gates, apply/accept/resign/shift + 60s cooldown)
  - `hostAdapter.ts` — `JapaPhase3HostPort`, `PHASE3_INTERACTION_IDS`, `toPhase3HudSlice`, `LocalPredictivePhase3HostPort`
  - `phase3.test.ts` — Unit test suite verifying adult-age guard, education/exam lifecycle, career/shift cooldown, revision conflicts, idempotency, and zero-currency invariants
- `src/lib/japa/phase4/` (Drop-in TRC Phase 4 relationships, emotions, boundaries & memories — schema `japa.phase4.relationships.v1`)
  - `types.ts`, `catalogues.ts`, `applyAction.ts`, `hostAdapter.ts`, `phase4.test.ts`
- `src/lib/japa/phase5/` (Drop-in TRC Phase 5 in-world phone, discovery & presence — schema `japa.phase5.social.v1`)
  - `types.ts`, `catalogues.ts`, `applyAction.ts`, `hostAdapter.ts`, `phase5.test.ts`
- `src/lib/japa/phase6/` (Drop-in TRC Phase 6 shared events, soft gifts & Favor ledger — schema `japa.phase6.shared.v1`)
  - `types.ts`, `catalogues.ts`, `applyAction.ts`, `hostAdapter.ts`, `phase6.test.ts`
- `src/lib/japa/phase7/` (Drop-in TRC Phase 7 property, ventures, migration & diaspora remittances — schema `japa.phase7.ventures.v1`)
  - `types.ts`, `catalogues.ts`, `applyAction.ts`, `hostAdapter.ts`, `index.ts`, `phase7.test.ts`
- `src/lib/japa/phase8/` (Drop-in TRC Phase 8 civic standing, non-graphic hearings, safety, ageing & canonical legacy — schema `japa.phase8.consequences.v1`)
  - `types.ts`, `catalogues.ts`, `applyAction.ts`, `hostAdapter.ts`, `index.ts`, `phase8.test.ts`
- `src/lib/japa/phase9/` (Drop-in TRC Phase 9 settings, opt-in telemetry, notices, world directory, feedback & launch readiness — schema `japa.phase9.production.v1`)
  - `types.ts`, `catalogues.ts`, `applyAction.ts`, `hostAdapter.ts`, `index.ts`, `phase9.test.ts`
- `src/japa/ui/` — Minimalist HUD overlay, `VitalsHud`, `DailyLifeMenuModal`, `IdentityCareerPanel`, `RelationshipsPanel`, `JapaPhonePanel`, `SharedSocialPanel`, `VenturesPanel`, `ConsequencesPanel`, `ProductionPanel`, Title screen, Character panel, Environment panel, Cities travel & Pause modals

---

## 7. Verification Commands & Current Results

Run from project root:

```bash
# 1. TypeScript check
npm run lint

# 2. Production bundle build
npm run build

# 3. Full pure simulation, crowd/traffic AI, Ara vehicle cache, weather/minimap/quest, GLB integrity, and Phases 2–9 contract test suites (68 tests)
npx tsx --test src/japa/sim/simulation.test.ts src/japa/sim/pedestrianCrowd.test.ts src/japa/sim/trafficCirculation.test.ts src/japa/sim/trafficAraVehicles.test.ts src/japa/sim/weatherCycle.test.ts src/japa/sim/minimapProjection.test.ts src/japa/sim/questDispatch.test.ts src/japa/sim/assetModelLoader.test.ts src/lib/japa/phase2/phase2.test.ts src/lib/japa/phase3/phase3.test.ts src/lib/japa/phase4/phase4.test.ts src/lib/japa/phase5/phase5.test.ts src/lib/japa/phase6/phase6.test.ts src/lib/japa/phase7/phase7.test.ts src/lib/japa/phase8/phase8.test.ts src/lib/japa/phase9/phase9.test.ts
```

**Latest Verified Results:**
- `npm run lint` (`tsc --noEmit`): **PASS** (0 errors)
- `npm run build` (`vite build`): **PASS**
- Unit & asset tests: **68 / 68 PASS** (Phase 1 simulation/crowd/traffic/Ara vehicle cache/weather/minimap/quest/GLB + Phases 2–9 contract suites)

---

## 8. TRC Mount Handoff Checklist for Grok

1. **Pull & Remap Imports:** Keep relative `../lib/japa/phase{2..9}` imports; TRC remaps on mount and converts `node:test` suites to `vitest`.
2. **Authoritative Host Ports (Phases 2–9):** Replace `LocalPredictivePhase2HostPort`..`LocalPredictivePhase9HostPort` with `TrcPhase2HostPort`..`TrcPhase9HostPort` mirroring into `saveBlob` (`phase7Ventures`, `phase8Consequences`, `phase9Production`) and re-deriving Phase 7 cross-phase context (`careerStanding`, `credentialIds`, `favorBalance`) server-side.
3. **Mint 3D GLB Optimization (Recommended before Mobile Launch):** `public/models/mint/` totals ~33 MB across 17 uncompressed `.glb` files. Run Draco/meshopt + KTX2/WebP compression in TRC's asset pipeline without changing any paths or asset IDs.
4. **Telemetry & Privacy:** Telemetry defaults strictly to OFF (`consented: false`) until explicitly toggled by the user inside `ProductionPanel`.
