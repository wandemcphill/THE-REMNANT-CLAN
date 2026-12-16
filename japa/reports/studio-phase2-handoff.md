# JAPA — Build Status & Cursor/Grok Handoff
 Report

**Game:** JAPA — The Living Human 
World  
**Host Platform:** The Remnant Clan (
TRC)  
**Module Entry Point:** `src/japa/Japa
WorldModule.tsx` (`<JapaWorldModule hostAdapt
er={...} phase2HostPort={...} />`)  
**Module
 Version:** `0.5.0-phase2-daily-life` (with P
hase 2 vitals contracts, Mint 3D + Quaternius
 CC0 upgrades, and Ara 3D suite)  
**Active M
ilestone:** **Phase 0, Phase 1 & Phase 2 Comp
lete — Ready for Grok/Cursor TRC Integratio
n**  
**Last Updated:** 2026-12-15

---

## 1
. Phase-by-Phase Roadmap Status

| Phase | Sc
ope | Status | Notes |
| --- | --- | --- | --
- |
| **Phase 0** | TRC module foundation & t
echnical proof | **PASS (Ready for TRC Mount)
** | Isolated `<JapaWorldModule />`, `JapaHos
tAdapter` boundary, Ara 3D rigged humanoids, 
local-only dev save/load clearly labelled, ze
ro TRC auth/wallet mutation. |
| **Phase 1** 
| Multi-city starting world & living district
s | **PASS (Ready for TRC Integration)** | La
gos, London, and Atlanta selectable as starti
ng cities (`tokyo` gated `coming_soon`); dist
inct districts with Quaternius + Mint 3D CC0 
architecture/trees/street props; enterable fu
rnished Residence, Café, and Office interior
s; drivable city vehicles with distinct physi
cs; wandering sidewalk pedestrians + schedule
d World Characters; dynamic weather/fog/time-
of-day presets; cross-city travel flow. |
| *
*Phase 2** | Daily life, health & physical de
velopment | **PASS (Ready for TRC Port Swap)*
* | Implements Grok's `japa.phase2.vitals.v1`
 contract (`src/lib/japa/phase2/`): all 7 vit
als (`hunger`, `hydration`, `sleep`, `energy`
, `hygiene`, `fitness`, `health`), wall-clock
 decay, revision concurrency + `revision_conf
lict` retry, idempotency, locomotion walk/spr
int modifiers, Vitals HUD (`VitalsHud`), cont
extual city food & gym menus (`DailyLifeMenuM
odal`), 3D walk-in shower, fridge, home mat, 
and city-specific outdoor fitness/park statio
ns in Lagos, London, and Atlanta. Zero curren
cy/wallet fields. |
| **Phase 3** | Identity,
 education & career | **NOT STARTED** | Waiti
ng on Grok's biography, timeline, school/exam
, and employment contracts. |
| **Phase 4** |
 Relationships, family & emotional life | **N
OT STARTED** | Waiting on Grok's relationship
 state, consent/boundary, and memory contract
s. |
| **Phase 5** | Phone, social discovery 
& multiplayer districts | **NOT STARTED** | W
aiting on TRC/Grok multiplayer networking, pr
esence, and in-game phone backend contracts. 
|
| **Phase 6** | Shared social life & econom
y presentation | **NOT STARTED** | Waiting on
 owner-approved JAPA currency model and Grok'
s authoritative ledger contracts. |
| **Phase
 7** | Business, wealth, property, travel & m
igration | **NOT STARTED** | Waiting on Grok'
s housing, business, remittance, and jurisdic
tion-rule contracts. |
| **Phase 8** | Betray
al, intrigue, crime, safety & permanent conse
quences | **NOT STARTED** | Waiting on Grok's
 canonical event/legal/death contracts. |
| *
*Phase 9** | Global society, advanced World C
haracters & legacy | **NOT STARTED** | Waitin
g on owner-approved roster expansion and offl
ine fidelity contracts. |

---

## 2. TRC Int
egration & Handoff Contract for Grok

### Mou
nt Point & Boundary
- **Component:** `JapaWor
ldModule` in `src/japa/JapaWorldModule.tsx`
-
 **Props:**
  - `hostAdapter?: JapaHostAdapte
r` (defined in `src/japa/contracts/types.ts`)

  - `phase2HostPort?: JapaPhase2HostPort` (d
efined in `src/lib/japa/phase2/hostAdapter.ts
`, schema `japa.phase2.vitals.v1`)
- **Curren
t Fallbacks:**
  - `LocalDevHostAdapter` (`sr
c/japa/contracts/localHostAdapter.ts`, `mode:
 'dev_local_adapter'`) storing state in `loca
lStorage` (`japa_trc_dev_save_v1`, `japa_trc_
dev_events_v1`).
  - `LocalPredictivePhase2Ho
stPort` (`src/lib/japa/phase2/hostAdapter.ts`
, `authorityMode: 'local_predictive'`) storin
g `VitalState` in `localStorage` (`japa_trc_d
ev_phase2_vitals_v1`) via `applyDailyLifeActi
onLocal`.
- **What Grok Replaces:** Pass TRC-
backed implementations of `JapaHostAdapter` (
`mode: 'trc_authoritative'`) and `JapaPhase2H
ostPort` (`authorityMode: 'trc_authoritative'
`, wired to `GET /api/japa/vitals` and `POST 
/api/japa/vitals/action`):
  - `getAuthentica
tedIdentity()` — bind authenticated TRC ses
sion user to canonical JAPA character ID.
  -
 `loadPlayerState()` / `savePlayerState(state
)` — persist `PlayerSaveState` to TRC/JAPA 
backend instead of `localStorage`.
  - `loadV
italState()` / `applyDailyLifeAction(req)` �
� authoritative vitals persistence with optim
istic `expectedRevision` checks and `idempote
ncyKey` replay.
  - `recordInteraction(event)
` — submit typed `JapaInteractionEvent` pay
loads to authoritative server endpoints.
  - 
`requestCityTravel(fromCity, toCity)` — enf
orce authoritative travel/availability rules.

- **Economy & Auth Isolation:** Strictly iso
lated. Zero TRC Coin, TRC wallet, prices, raf
fle, payment rail, or standalone login/signup
 systems exist in this module.

### Runtime &
 Technical Compatibility Manifest
- **Framewo
rk:** React 19 + TypeScript + Vite 8 (`vite.c
onfig.ts`) + Tailwind CSS 4
- **3D Renderer:*
* Three.js `0.187.0` WebGL2 (`THREE.ACESFilmi
cToneMapping`, `THREE.PCFShadowMap`, `RoomEnv
ironment` PMREM IBL, automatic software WebGL
 fallback pacing)
- **Character & Vehicle Pip
eline:** `ara3d@0.29.0` runtime GLB generator
 (MIT runtime + CC0 MakeHuman meshes + CMU mo
cap) with instant procedural fallback rigs
- 
**Coordinate System:** Right-handed Y-up, `1 
unit = 1 meter`, `-Z` North; all character, v
ehicle, building, and prop pivots normalized 
to bottom-center (`y = 0` flush with ground)

- **Shared-VRAM Disposal Contract:** Cached G
LB clones from `src/japa/world/assetModelLoad
er.ts` are tagged `userData.sharedAssetMesh =
 true`; scene disposal (`district.dispose()`,
 `interior.dispose()`) skips shared meshes so
 city travel and interior transitions never d
ispose cached GPU buffers.

---

## 3. Scenes
, Cities & Navigation

| City ID | District I
D | Display Name | Availability | Enterable I
nteriors | Vehicles |
| --- | --- | --- | ---
 | --- | --- |
| `lagos` | `lagos_vi_waterfro
nt` | Lagos — Victoria Island Crescent | `a
vailable` | `lagos_res_01` (Residence), `lago
s_cafe_01` (Café), `lagos_office_01` (Office
) | Executive City Sedan, Lagos Danfo Commute
r, Lagos Keke Napep |
| `london` | `london_sh
oreditch_terrace` | London — Redchurch Terr
ace | `available` | `london_res_01` (Residenc
e), `london_cafe_01` (Café), `london_office_
01` (Office) | London Black Cab, Route 38 Red
 Bus, Shoreditch Courier Bike |
| `atlanta` |
 `atlanta_midtown_peachtree` | Atlanta — Pe
achtree Midtown | `available` | `atlanta_res_
01` (Residence), `atlanta_cafe_01` (Café), `
atlanta_office_01` (Office) | Piedmont Crosso
ver SUV, Midtown Muscle Coupe, Peachtree Spor
t Cruiser |
| `tokyo` | `tokyo_shibuya_pendin
g` | Tokyo — Daikanyama (Scheduled) | `comi
ng_soon` | Gated (not playable) | None |

**U
RL Launch Shortcuts (Dev Preview):**
- `/` �
� Title screen with city selector (`lagos`, `
london`, `atlanta`)
- `/?autostart=1&city=lag
os` (or `london` / `atlanta`) — Skip title 
screen directly into selected city

---

## 4
. Controls & Implemented Interactions

### In
put Map
- `W A S D` / Arrow Keys: Walk / Stee
r & Drive (`Shift` to sprint on foot)
- `E`: 
Context-sensitive primary interaction (enter/
exit building, enter/exit vehicle, sit, sleep
, use appliance, order at counter, use desk, 
greet NPC/pedestrian)
- `V`: Cycle camera (`t
hird_person` -> `close_up` -> `overhead`)
- P
ointer drag on canvas: Orbit camera
- `N`: To
ggle Daily Vitals HUD (`VitalsHud`)
- `C`: Op
en Character panel (18 Ara 3D presets, custom
 `ara3dgen.com` URL/seed, 11 carried props, 7
 facial expressions, 9 street emotes)
- `L`: 
Open Environment panel (Dawn / Midday / Golde
n Hour / Midnight presets, continuous time-of
-day slider, Rain toggle, Atmospheric Fog tog
gle)
- `T`: Open Cities travel modal
- `H`: T
oggle bottom quick-control dock
- `M`: Mute/u
nmute procedural Web Audio
- `Esc` / `P`: Clo
se active Daily Life menu (if open), or toggl
e Pause menu

### Interaction Identifiers & I
mplementation Status

| Interaction Pattern |
 Status | Notes |
| --- | --- | --- |
| `japa
:{cityId}:{buildingId}:door_enter` / `:door_e
xit` | **FUNCTIONAL (Local Save)** | Streams 
furnished interior on demand; hides district 
outdoors; protects camera from wall/awning cl
ipping. |
| `japa:{cityId}:{vehicleId}:enter`
 | **FUNCTIONAL** | Distinct handling profile
s (`city_sedan`, `transit_bus`, `urban_suv`, 
`keke_tricycle`, `dispatch_motorcycle`), whee
l spin, suspension tilt, collision, seated vi
sible driver. |
| `japa:{cityId}:{buildingId}
:sofa_01:sit`, `:bench_*:sit`, `:table_*:sit`
 | **FUNCTIONAL (Phase 2 Rest)** | Snaps char
acter to seated pose; displays `Rest (+Energy
)` action wired to Phase 2 `rest` action. |
|
 `japa:{cityId}:{buildingId}:bed_01:sleep` | 
**FUNCTIONAL (Phase 2 Sleep)** | Sleep pose +
 restores Sleep, Energy, and Health via `Japa
Phase2HostPort`. |
| `japa:{cityId}:{building
Id}:bathroom_shower:use` | **FUNCTIONAL (Phas
e 2 Hygiene)** | Residence walk-in glass show
er; restores Hygiene and applies `Refreshed` 
effect. |
| `japa:{cityId}:{buildingId}:kitch
en_stove:use` / `:fridge:take` | **FUNCTIONAL
 (Phase 2 Home Food)** | Opens contextual hom
e stove / fridge menu (`food.global.*`) for c
ooking, leftovers, and filtered water. |
| `j
apa:{cityId}:{buildingId}:shop_counter:order`
 | **FUNCTIONAL (Phase 2 City Café)** | Open
s city-specific Café menu (Lagos Jollof/Suya
/Zobo/Akara, London Flat White/Full English/M
eat Pie/Spritz, Atlanta Chicken Bowl/Peach Te
a/Cold Brew/Biscuit Plate); zero prices/walle
t mutation. |
| `japa:{cityId}:{buildingId}:h
ome_mat:use` | **FUNCTIONAL (Phase 2 Home Exe
rcise)** | Residence exercise mat & dumbbells
; opens mobility/stretch/conditioning menu. |

| `japa:{cityId}:{districtId}:gym_station:us
e` / `:park_circuit:use` | **FUNCTIONAL (Phas
e 2 Outdoor Fitness)** | City-specific outdoo
r stations: Lagos VI Heavy-Bag Boxing, London
 Redchurch Fitness & Yoga Deck, Atlanta Peach
tree Park Basketball Circuit. |
| `japa:{city
Id}:{buildingId}:desk_*:work` | **LOCAL-ONLY 
/ EVENT LOGGED** | Seated workstation pose + 
event log; Phase 3 will hook employment shift
s. |
| `japa:{cityId}:{characterId}:greet` | 
**FUNCTIONAL (Local Dialogue)** | Triggers ha
ndshake/wave animations on player and NPCs/pe
destrians. |
| `japa:travel:{fromCity}_to_{to
City}` | **LOCAL-ONLY (Adapter Ready)** | Unl
oads old district cleanly, loads destination 
city, persists via `JapaHostAdapter`. |

---


## 5. Asset Inventory & Licensing / Provenan
ce

| Source | Format & Location | Count | Li
cense / Provenance | Usage |
| --- | --- | --
- | --- | --- |
| **Ara 3D Gen (`ara3d@0.29.0
`)** | Runtime GLB (`src/japa/world/araCharac
terBridge.ts`, `araVehicleBridge.ts`) | 18 pl
ayer presets, 12 city NPCs, featured sidewalk
 pedestrians, 9 city vehicles | MIT runtime (
`ara3d`) + CC0 MakeHuman character meshes + C
MU mocap clips (`ara3dgen.com`) | Rigged huma
ns with expressions, carried props (`head_loa
d`, `briefcase`, `handbag`, etc.), street emo
tes, and fitted drivable vehicles. |
| **Quat
ernius CC0** | Local binary `.glb` in `public
/models/quaternius/` | 26 files (~6.4 MB tota
l) | CC0 Public Domain (`quaternius.com` via 
`trebeljahr/quaternius-showcase`) | Multi-sto
ry skyline/backdrop buildings (`Building1_Lar
ge`..`4`, `2Story_*`, `3Story_*`, `4Story_*`,
 `6Story_*`), streetlights, traffic lights, s
treet signs (`Sign_Stop`, `Sign_NoParking`), 
trees (`PalmTree_1`, `BirchTree_1`, `CommonTr
ee_1`), bushes (`Bush_1`, `BushBerries_1`), i
nterior fridge, bookshelf, chairs, houseplant
s. |
| **Mint 3D CC0** | Local binary `.glb` 
in `public/models/mint/` | 17 files (~33 MB t
otal) | CC0 Public Domain (`mint.gg/free-3d-m
odels/`) | Regional trees (`royal-palm-tree`,
 `alder-tree`, `low-poly-oak-tree`), urban pr
ops (`bus-stop-shelter`, `slatted-park-bench`
, `low-poly-street-lamp`, `metal-street-trash
-can`, `red-fire-hydrant`, `cylindrical-pilla
r-post-box`, `low-poly-traffic-light`, `concr
ete-street-planter`), interior hero furniture
 (`beige-three-seat-sofa`, `double-bed-with-h
eadboard`, `cafe-bistro-table`, `executive-of
fice-desk`, `office-desk-chair`, `areca-palm-
in-white-planter`). |
| **Procedural Canvas P
BR & Audio** | Runtime generated (`src/japa/w
orld/textures.ts`, `audio.ts`) | N/A | Projec
t original | Asphalt, sidewalk, brick, stucco
, tower facade/emissive, wood/tile/slate inte
rior floors, storefront signage, contact shad
ows, Web Audio engine/ambience. |

---

## 6.
 Codebase Architecture Map

- `src/japa/JapaW
orldModule.tsx` — React host-mountable modu
le boundary & HUD state bridge
- `src/japa/co
ntracts/`
  - `types.ts` — Shared TypeScrip
t interfaces (`JapaHostAdapter`, `PlayerSaveS
tate`, `JapaInteractionEvent`, `CityConfig`, 
`AssetManifestEntry`, `EngineHudSnapshot`)
  
- `cityCatalogue.ts` — Configurable multi-c
ity roster (`CITY_CATALOGUE`), vehicle profil
es, Ara 3D preset lists, `JAPA_COMPATIBILITY_
MANIFEST`, `JAPA_ASSET_MANIFEST`
  - `localHo
stAdapter.ts` — `LocalDevHostAdapter` (`loc
alStorage` dev persistence)
- `src/japa/sim/`
 (Pure, engine-independent, unit-tested simul
ation logic)
  - `collision.ts` — Circle-vs
-AABB collision & bounds clamping
  - `vehicl
ePhysics.ts` — Distinct vehicle handling ph
ysics, steering, braking, reverse, gear/speed
 helpers
  - `interactionSystem.ts` — Neare
st-interactable resolver, time-of-day solar c
urve, weather/fog/lighting atmosphere calcula
tor
  - `pedestrianCrowd.ts` — Dynamic side
walk pedestrian spawning, density scaling, cr
osswalk vehicle-yield safety, wandering AI
  
- `*.test.ts` — Automated Node test suites 
(`simulation.test.ts`, `pedestrianCrowd.test.
ts`, `assetModelLoader.test.ts`)
- `src/japa/
world/` (Three.js presentation layer)
  - `Ja
paEngine.ts` — Main WebGL2 renderer, camera
 controller, input hub, city/interior streami
ng, animation loop
  - `cityBuilder.ts` — M
ulti-city district builder + Quaternius/Mint 
GLB upgrade slots
  - `interiors.ts` — On-d
emand Residence, Café, and Office interior b
uilder + Mint/Quaternius furniture slots
  - 
`assetModelLoader.ts` — Cached `GLTFLoader`
 with pure bottom-center scale normalization 
& shared-VRAM protection
  - `araCharacterBri
dge.ts`, `araVehicleBridge.ts`, `humanCharact
er.ts`, `vehicles.ts` — Ara 3D Gen & progre
ssive fallback rigs
  - `pedestrianManager.ts
` — Sidewalk crowd visual manager & feature
d Ara 3D crowd hydration
  - `textures.ts`, `
audio.ts` — Procedural PBR textures & Web A
udio synthesizer
- `src/lib/japa/phase2/` (Dr
op-in TRC Phase 2 vitals & daily-life contrac
t package — schema `japa.phase2.vitals.v1`)

  - `types.ts` — `VitalState`, `VitalMap`,
 `deriveLocomotionModifiers`, `DailyLifeActio
nRequest`, `DailyLifeActionResult`, `Phase2Hu
dVitalsSlice`
  - `catalogues.ts` — City-sp
ecific & global food/drink/gym catalogues (ze
ro currency fields)
  - `decay.ts` — Pure w
all-clock vital decay & effect pruning
  - `a
pplyAction.ts` — `applyDailyLifeActionLocal
` (optimistic revision checks, idempotency, c
ooldowns, energy gates, conditioning progress
)
  - `hostAdapter.ts` — `JapaPhase2HostPor
t` interface, `PHASE2_INTERACTION_IDS`, `Loca
lPredictivePhase2HostPort`
  - `phase2.test.t
s` — Unit test suite covering decay, locomo
tion modifiers, catalogues, and action applic
ation
- `src/japa/ui/` — Minimalist HUD ove
rlay, `VitalsHud`, `DailyLifeMenuModal`, Titl
e screen, Character panel, Environment panel,
 Cities travel & Pause modals

---

## 7. Ver
ification Commands & Current Results

Run fro
m project root:

```bash
# 1. Dependency chec
k
bun install --frozen-lockfile

# 2. TypeScr
ipt check
npm run lint

# 3. Production bundl
e build
npm run build

# 4. Pure simulation, 
crowd AI, GLB integrity & Phase 2 vitals test
s (27 tests)
npx tsx --test src/japa/sim/simu
lation.test.ts src/japa/sim/pedestrianCrowd.t
est.ts src/japa/sim/assetModelLoader.test.ts 
src/lib/japa/phase2/phase2.test.ts
```

**Lat
est Verified Results:**
- `bun install --froz
en-lockfile`: **PASS** (exit code 0)
- `npm r
un lint` (`tsc --noEmit`): **PASS** (0 errors
)
- `npm run build` (`vite build`): **PASS**

- Unit & asset tests: **27 / 27 PASS** (Phase
 1 simulation, crowd AI, GLB header validatio
n, and Phase 2 vitals/decay/locomotion/action
s)

---

## 8. Known Limitations & Open Depen
dencies for Grok Before Phase 3

1. **Mint 3D
 GLB Optimization (Recommended before Mobile 
Launch):** `public/models/mint/` totals ~33 M
B across 17 uncompressed `.glb` files (1.2–
3.7 MB each). Grok's asset pipeline can run D
raco/meshopt + KTX2/WebP texture compression 
to cut bundle size by ~70–80% for mobile TR
C clients without changing any code paths or 
asset IDs.
2. **Enterable Building Exteriors:
** Backdrop skyline blocks use Quaternius GLB
s while the 3 enterable hero storefronts per 
city use modular architectural shells so door
ways, signage, and awnings align precisely wi
th enter/exit colliders. Can be swapped to cu
stom enterable GLBs when supplied by Grok.
3.
 **Persistence & Vitals Authority:** Currentl
y backed by `LocalDevHostAdapter` and `LocalP
redictivePhase2HostPort` (`localStorage`). Sw
ap in TRC's authoritative `JapaHostAdapter` a
nd `JapaPhase2HostPort` (`/api/japa/vitals` &
 `/api/japa/vitals/action`) via `<JapaWorldMo
dule hostAdapter={...} phase2HostPort={...} /
>`.
4. **Phase 3 Contracts Needed from Grok:*
* Biography, life-event timeline, education/e
xam, and employment shift schemas before star
ting Phase 3.


