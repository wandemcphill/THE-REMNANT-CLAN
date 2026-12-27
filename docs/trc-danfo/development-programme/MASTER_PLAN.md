# TRC Danfo — Master Development Programme Plan

**Branch:** `feat/danfo-playable-release-1`  
**Baseline Commit:** `7e3095901e90b71dc4972d1889827ac4abb6b796`  
**Programme Started:** 2026-12-26  

## 1. Protected Assets & Non-Negotiable Constraints

| Asset / System | Location | Protection Status |
|---|---|---|
| V9 Blender Baseline | `C:\TRC-DANFO-Geodata\prepared\blender_export\oshodi_core_lagos_world_v9.blend` (`35,465,322` bytes) | **IMMUTABLE** — never overwrite or delete |
| Tarmac R1 Checkpoint | `C:\TRC-DANFO-Geodata\prepared\blender_export\oshodi_core_lagos_world_v9_tarmac_r1.blend` (`36,510,570` bytes) | **IMMUTABLE** — accepted checkpoint |
| Exported V9 World & Lanes | `public/assets/world/oshodi_v9/` | **READ-ONLY** — new expansions live in separately versioned folders |
| Pre-existing dirty working tree | `oshodi_v5/`, `oshodi_v6/`, in-progress ad/session files | **PRESERVE** — selectively stage only verified files per phase |
| TRC Platform Wallet (`trc_coin`) | Supabase finance tables | **ISOLATED** — zero wallet mutations during gameplay or QA |

## 2. Phase 0 — Development Gap Register

Status legend: **Accepted** = working & accepted | **Partial** = implemented, needs completion | **Missing** = needs new implementation

| Domain | Subsystem | Status | Key Gaps Identified |
|---|---|---|---|
| World / Roads | V9 Tarmac, kerbs, drains, sidewalks, flyovers, wet asphalt (`7e30959`) | **Accepted** | Keep intact; extend builder to support expanded OSM corridor & roadwork props |
| World / Environment | Urban dressing (residential/commercial diversity, streetlights, poles/cables, signs, market life, compound walls, Nigerian GLB houses) | **Partial** | `suppliedWorldProps.ts` places 45 GLBs without checking V9 road overlap; no streetlights/poles/overhead cables/gantry signs/kiosks/compound walls/market village dressing along mapped roads |
| Geography | Playable road network (`oshodi_v9_lanes.json`: 152 segments, `±360m` enforcement) | **Partial** | Only covers Oshodi core (`152` segments); `C:\TRC-DANFO-Geodata\prepared\layers\roads.geojson` has **10,072 real OSM ways** covering Oshodi–Ikeja (`lon 3.298..3.407, lat 6.463..6.638`) + `132` transport stops |
| Geography | Interactive map & minimap | **Partial** | `InteractiveLagosMapModal.tsx` & `DrivingHUD.tsx` draw the 11-node macro schematic rather than the real mapped EPSG:32631 corridor |
| Traffic & Humans | AI vehicle classes, right-hand lane movement, `mustStop` braking | **Partial** | Missing smooth multi-lane overtaking, breakdown pull-over with hazard state, explicit mapped traffic-light obedience, richer queue spacing, and zebra-crossing-only pedestrian crossing logic |
| Driving Modes & Nav | Auto-Drive & Self-Drive + Dijkstra (`roadGraph.ts`) | **Partial** | Missing turn-by-turn instruction engine, distance-to-next-turn HUD, off-route detection & reroute suggestion, traffic-ahead/pothole/flood warnings, safe pull-over on Auto-Drive events, and `low_traffic` route option |
| Passengers & Economy | Boarding, tickets, Naira change, strict robbery accounting (`economyService.ts`) | **Partial** | Group offers are strictly all-or-nothing (no partial seat acceptance); missing grouped multi-destination itinerary view, contextual conductor advice engine, and concise daily P&L breakdown |
| Roadside Events | Agbero, LASTMA, robbery, fuel station (`encounterService.ts`) | **Partial** | No unified contextual decision queue (risk of overlapping popups); missing Police Checkpoint, Breakdown, Flood Closure, Traffic Incident, Roadside Seller, Unusual Passenger (behaviour-based only), Fuel Shortage encounters |
| Time, Seasons & Weather | `lagosCalendar.ts`, `roadConditions.ts`, `worldClock.ts`, `trafficProvider.ts` | **Partial** | Missing explicit Dawn/Morning Rush/Afternoon/Evening/Night labels, server-side weather/traffic adapter route (`/api/danfo/conditions`), dynamic fog/visibility response, and roadworks cones/flood visual cues |
| Advertising | `billboardSystem.ts`, `/api/danfo/ads` (untracked scaffold) | **Partial** | District-targeted ad rotation & scheduling needs hardening across expanded districts, physical terminal/market signage placements, and clean impression telemetry wiring |
| Multiplayer & Spectator | `roadChallengeService.ts`, `/api/danfo/sessions` & `realtimeSync.ts` (untracked scaffold) | **Missing / Partial** | No server-authoritative Road Challenge race room API (create/join/start/progress/reconnect/ranking); no read-only Spectator overlay + locked spectator camera |
| Vehicle, Camera & Audio | `vehiclePhysics.ts`, `LagosEngineController.ts`, `audioEngine.ts` | **Partial** | Missing `cinematic` camera mode; audio lacks road/tyre noise, traffic horn ambience, market/terminal murmur, and indicator tick; suspension/steering feel can be tuned per class |
| Performance & QA | `17` draw-call road network; `272` Vitest files green | **Partial** | Need live FPS/p50/p95/memory benchmark report after all phases across Danfo, Korope, Keke, Auto/Self-Drive, Rain, Spectator, and Expanded Corridor |

## 3. Dependency-Aware Phase Sequence

```mermaid
flowchart LR
  P0["P0: Audit & Master Plan"] --> P1["P1: Urban Environment"]
  P0 --> P2["P2: Expanded OSM Geography"]
  P1 --> P3["P3: Traffic & Human Behaviour"]
  P2 --> P3
  P2 --> P4["P4: Dual Modes & Navigation"]
  P3 --> P4
  P4 --> P5["P5: Passenger Loop & Economy"]
  P5 --> P6["P6: Unified Decision Queue"]
  P2 --> P7["P7: Calendar, Weather & Conditions"]
  P6 --> P7
  P1 --> P8["P8: Location-Aware Ads"]
  P2 --> P8
  P4 --> P9["P9: Multiplayer & Spectator"]
  P7 --> P9
  P3 --> P10["P10: Physics, Camera & Audio"]
  P9 --> P11["P11: Perf, Tests & Final Report"]
  P8 --> P11
  P10 --> P11
```

## 4. Phase Complexity, Scope & Acceptance Criteria

| Phase | Complexity | Core Deliverables | Acceptance Criteria |
|---|---|---|---|
| **P0** | Low | `MASTER_PLAN.md`, gap register, baseline verification | Baseline SHA, dirty tree & protected assets documented |
| **P1** | High | `lagosUrbanEnvironmentBuilder.ts` (merged streetlights, power poles & cables, directional gantry signs, traffic lights, kiosks, stalls, compound walls, trees, checkpoint booths), road-clear `suppliedWorldProps.ts` with Nigerian Surulere GLBs | Visually recognisable Lagos streets, markets, compounds & signage; zero props on tarmac; low draw-call budget |
| **P2** | High | `scripts/trc-danfo/build-oshodi-ikeja-road-network.mjs`, `public/assets/world/oshodi_v10_expanded/oshodi_ikeja_lanes_v2.json` from real OSM `roads.geojson` + `transport.geojson`, expanded enforcement boundary & real-geometry SVG map + roadside static obstacle boxes | Connected expanded real-OSM corridor; measured EPSG:32631 lengths vs estimates clearly labelled; V9 JSON untouched |
| **P3** | High | Enhanced `trafficAndPedestrians.ts`: lane-change/overtaking, junction turning, queue formation, traffic-light obedience, breakdown pull-over, road-class restrictions, zebra-only pedestrian crossing, distance LOD | Zero teleportation/clipping; multi-class Nigerian right-hand traffic; pedestrians yield/cross properly; automated tests |
| **P4** | Medium-High | `navigationEngine.ts` (turn-by-turn, off-route detection, rerouting, hazard warnings, `fastest`/`shortest`/`low_traffic`), Auto-Drive safe pull-over & route following, compact HUD turn banner | Both Auto-Drive & Self-Drive tested on real routes with turn instructions, off-route detection & reroute |
| **P5** | Medium-High | Partial group acceptance, multi-destination itinerary, `conductorDialogue.ts`, daily P&L breakdown in HUD/Operations Hub | Accept `1..min(groupSize, freeSeats)`; multi-stop drop-off; authentic Nigerian dialogue; balanced economy tests |
| **P6** | Medium-High | `decisionQueue.ts` (strict single-modal priority queue) + Police checkpoint, Fuel shortage, Breakdown, Flood closure, Traffic incident, Roadside seller, Unusual passenger (behaviour-only cues) | Only 1 contextual decision active at a time; zero demographic profiling; economy & driving consequences wired |
| **P7** | Medium | Enhanced `lagosCalendar.ts` (5 day phases, 3 seasons), `/api/danfo/conditions` honest server adapter (`LIVE`/`HISTORICAL`/`SIMULATED`), fog/visibility/headlights/wipers/flood handling | Clear source badge; zero fake live data; weather changes tarmac, visibility, handling & route penalties |
| **P8** | Medium | Hardened `billboardSystem.ts` + district-targeted `/api/danfo/ads` rotation across expanded districts + terminal/market banners + non-blocking impression reporting | Platform-wide vs district-specific ads verified; never blocks driving view |
| **P9** | High | `multiplayerRaceService.ts`, `/api/danfo/races` (create/join/start/progress/reconnect/ranking), read-only `SpectatorPanel.tsx` + locked spectator camera, honest `LIVE PLAYER` vs `SIMULATED AI` badges | Server-backed race state tested; spectator cannot mutate driver state; missing Supabase migration noted honestly |
| **P10** | Medium | `cinematic` camera mode, enhanced `vehiclePhysics.ts` feel per class, richer `audioEngine.ts` (tyre/road roll, traffic horn ambience, market/terminal murmur, indicator click) | Distinct feel & audio for Keke/Korope/Danfo/Transit; zero external audio deps; smooth 5-mode camera cycle |
| **P11** | High | Live authenticated FPS/memory/draw-call benchmark, full Vitest, `tsc --noEmit`, `next build`, visual contact sheets, 5 programme docs committed & pushed | Zero console errors, zero wallet mutations, all tests/types/build green, honest limitations & next steps |

## 5. Known External Dependencies (Non-Blocking)

- `TOMTOM_API_KEY` / `NEXT_PUBLIC_MAPBOX_TOKEN` / `OPENWEATHER_API_KEY`: not configured in `.env.local`; adapters return honest `SIMULATED` feeds with separate game-clock vs wall-clock timestamps.
- Waze for Cities: requires municipal data-sharing agreement.
- Google Maps Platform: not blended into custom Three.js geometry due to ToS.
- Supabase migration `20261393_trc_danfo_multiplayer_and_ads.sql`: untracked local SQL file; verified read-only before relying on live DB tables. (Durable Road Challenge tables `trc_danfo_races` & `trc_danfo_race_participants` were subsequently applied via `20261401_trc_danfo_races.sql` and hardened to server-authoritative `service_role` writes via `20261402_trc_danfo_races_hardening.sql`.)

## 6. Release Integration & Hardening Closure (2026-12-27)

Completed closure phases following `785fa81`:
- **Closure P2 (`823e4de`):** Revoked all direct `authenticated` write grants/policies on `trc_danfo_races` & `trc_danfo_race_participants`; added `pos_x/pos_y/pos_z/heading`; moved all mutations server-side behind `createDanfoRaceAdminClient()` with anti-teleport (`422`), disconnect (`409`), vehicle allowlist (`400`), host-only start (`403`), and `7` adversarial tests.
- **Closure P1 & P3 (`f22b424`, `05882f3`):** Connected real `/api/danfo/races` UI (create/join/start/disconnect/reconnect/delete + `2s` progress sync + live HUD) and read-only 3D spectator camera (`READ-ONLY SPECTATOR CAMERA` vs `LIVE TELEMETRY VIEWER`).
- **Closure P4 (`d2e8743`, `2e13f61`, `eb42811`):** Subsystem profiling + wall-clock `frameMsEma` dynamic resolution scaling (`0.72`) + `SkinnedMesh` cull tightening (`8.5 → 11.5 FPS`, `p50 116.7 → 83.4 ms` on `Intel HD Graphics 620`; `30 FPS` target remains open due to `176` `SkinnedMesh`es / `915k` tris).
- **Closure P5 (`0ef5dcc`):** Upgraded flat kiosk/stall/tree placeholders into textured rolling-shutter Lagos shopfronts, 4-post striped market stalls, sandcrete block walls with piers/coping, hazard-striped checkpoint kiosks, and 5-lobe organic trees (`0` road-clearance violations, `26` draw calls).
- **Closure P6:** 3-account live E2E evidence saved separately in `docs/visual-evidence/trc-danfo/release-hardening-closure/` while preserving historical `batching-races-menus/verification_meta.json` intact.
