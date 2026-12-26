# TRC Danfo — System Architecture

## 1. High-Level Architecture

```mermaid
flowchart TB
  subgraph Geodata["Real Geospatial Sources (Read-Only)"]
    V9["oshodi_core_lagos_world_v9.blend / oshodi_v9/"]
    OSM["prepared/layers/roads.geojson (10,072 ways) + transport.geojson (132 stops)"]
  end

  subgraph Build["Offline Compiler"]
    SCRIPT["scripts/trc-danfo/build-oshodi-ikeja-road-network.mjs"]
    EXP["public/assets/world/oshodi_v10_expanded/oshodi_ikeja_lanes_v2.json (482 segs, 67.38 km)"]
  end

  subgraph Engine["Three.js Runtime (LagosEngineController)"]
    ROAD["lagosRoadNetworkMeshBuilder.ts + lagosRoadMaterials.ts (17 draw calls)"]
    URBAN["lagosUrbanEnvironmentBuilder.ts (26 instanced draw calls, 0 road overlap)"]
    TILES["oshodiTileStreamer.ts (115 V9 spatial building tiles)"]
    PROPS["suppliedWorldProps.ts (road-nudged Surulere/Fuel/Workshop GLBs)"]
    TRAFFIC["trafficAndPedestrians.ts (right-hand AI, overtaking, breakdown pull-over, crossing yield)"]
    PHYS["vehiclePhysics.ts (dynamic bounds, AABB + swept collisions, weather physics)"]
    AUDIO["audioEngine.ts (Web Audio engine, rain, wet/dry tyre roll, horn, indicator)"]
    ADS["billboardSystem.ts (slot -> district -> platform scheduled & weighted)"]
  end

  subgraph Gameplay["Pure Decoupled Domain Modules (Vitest-tested)"]
    NAV["navigationEngine.ts (turn-by-turn, off-route, reroute, pull-over)"]
    FARE["fareCollectionService.ts (partial group pickup, multi-stop itinerary, tickets)"]
    COND["conductorDialogue.ts (contextual Nigerian voice)"]
    ECON["economyService.ts (P&L, strict robbery cash isolation)"]
    QUEUE["decisionQueue.ts (strict single-modal priority queue)"]
    CAL["lagosCalendar.ts + roadConditions.ts (5 day periods, 3 seasons, visibility)"]
    RACE["multiplayerRaceService.ts (lobby/countdown/racing/completed, AI flag)"]
  end

  subgraph API["Next.js App Router APIs"]
    CAPI["/api/danfo/conditions (server-side keys, honest SIMULATED fallback)"]
    RAPI["/api/danfo/races (authenticated Race Room API)"]
    AAPI["/api/danfo/ads & /api/danfo/sessions"]
  end

  V9 --> SCRIPT
  OSM --> SCRIPT
  SCRIPT --> EXP
  EXP --> ROAD
  EXP --> URBAN
  EXP --> TRAFFIC
  EXP --> PROPS
  TILES --> Engine
  ROAD --> Engine
  URBAN --> Engine
  TRAFFIC --> Engine
  PHYS --> Engine
  AUDIO --> Engine
  ADS --> Engine
  Gameplay --> Engine
  API --> Gameplay
```

## 2. Geometry & Coordinate Agreement

- **Projection:** `WGS84 (EPSG:4326)` → `UTM Zone 31N (EPSG:32631)` centered at `localOriginUtm = [538848.912, 724818.808]`.
- **Single Source of Truth:** Both the rendered tarmac (`lagosRoadNetworkMeshBuilder.ts`), urban dressing clearance (`lagosUrbanEnvironmentBuilder.ts`), hero prop placement (`suppliedWorldProps.ts`), AI traffic (`trafficAndPedestrians.ts`), and player carriageway enforcement (`laneNetwork.ts`) read the identical `oshodi_ikeja_lanes_v2.json` polylines (with automatic fallback to `oshodi_v9_lanes.json`).
- **Dynamic Boundaries:** Default V9 helper constant remains `OSHODI_LANE_ENFORCEMENT_BOUNDARY_M = 360`; expanded corridor enables `EXPANDED_LANE_ENFORCEMENT_BOUNDARY_M = 980` dynamically inside both `laneNetwork.ts` and `stepVehiclePhysics()`.

## 3. Financial & Data Integrity Rules

- **TRC Platform Wallet Separation:** `economyService.ts` tracks in-game Naira exclusively inside Danfo career state; zero `trc_coin` mutations occur during gameplay or QA.
- **Protected Robbery Accounting:** Robbery encounters deduct strictly from `currentDayCash`; `bankedSavings` and `historicalEarnings` are never reduced.
- **Honest External Feeds:** Weather and traffic sources explicitly carry `LIVE`, `HISTORICAL`, or `SIMULATED` provenance tags, with real wall-clock `fetchedAtIso` decoupled from the accelerated in-game Lagos calendar clock.
- **Honest Multiplayer Labelling:** Every race participant carries `isSimulatedAi: boolean`; UI badges clearly distinguish `[LIVE PLAYER]` from `[SIMULATED AI]`.

## 4. Performance Strategy

- **Merged Road Geometry:** All 482 segments (`465,533 m²` asphalt, 181 junction aprons, 69 zebra crossings, 4 flyovers, 8 approach ramps, 2,608 patches/potholes, gutters, kerbs, sidewalks, verges, wet puddles) render in **17 static draw calls** (`castShadow = false`).
- **Instanced Urban Dressing:** 379 streetlights, 1,284 power poles, 896 overhead cable spans, 84 traffic lights, kiosks, stalls, compound walls, checkpoint booths & trees render in **26 draw calls** (`isInDetailRadius` trims distant peripheral clutter beyond `560 m` while preserving full skyline poles/signs/lights).
- **Zero Extra WebGL Contexts:** Interactive map (`InteractiveLagosMapModal.tsx`) renders real 482-segment EPSG:32631 roads as lightweight SVG paths.
