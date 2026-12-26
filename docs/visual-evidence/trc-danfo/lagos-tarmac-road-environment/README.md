# TRC Danfo — Real Lagos Tarmac & Road Environment

Visual acceptance evidence and technical verification for replacing the flat beige ground + narrow grey strip with a continuous, full-width, V9 `EPSG:32631`-driven Lagos tarmac road network and developed urban ground fabric.

## 1. Visual Contact Sheet & Before/After Comparisons

### Contact Sheet (All 7 Required Gameplay Views + Corridor Aerial)
![TRC Danfo Real Lagos Tarmac Contact Sheet](contact_sheet.png)

### Before vs After — Ground-Level Road Surface
![Before vs After Street Tarmac](before_after_street_tarmac.png)

### Before vs After — Aerial Continuous Road Network & Urban Ground
![Before vs After Aerial Network](before_after_aerial_network.png)

### Separately Versioned Blender Tarmac Asset (`oshodi_core_lagos_world_v9_tarmac_r1.blend`)
- **Protected V9 Baseline (100% Untouched):** `C:\TRC-DANFO-Geodata\prepared\blender_export\oshodi_core_lagos_world_v9.blend` — `35,465,322` bytes, last saved `2026-12-26 09:52:25` (verified unchanged before and after all operations).
- **Reversible Versioned Tarmac File:** `C:\TRC-DANFO-Geodata\prepared\blender_export\oshodi_core_lagos_world_v9_tarmac_r1.blend` (`36,510,570` bytes) with reversible collection `TRC_V9_Tarmac_Network_r1` (12 merged road/kerb/drainage/sidewalk/verge/median/flyover/marking meshes generated directly from `oshodi_v9_lanes.json`).

| Blender Render | Description |
|---|---|
| ![Blender Aerial Tarmac](blender_01_aerial_tarmac.png) | Aerial Oshodi Interchange view showing continuous full-width asphalt expressways, twin flyovers, curved ramps, kerbs, drains, laterite verges, and urban compound ground |
| ![Blender Street Junction & Market](blender_02_street_junction_flyover.png) | Street/corridor view showing tarmac passing directly alongside Oshodi Market stalls, rail corridor, sidewalks, kerbs, drainage gutters, and northern arterial |

---

## 2. All 7 Required Authenticated Gameplay Views (`1280×720`)

Captured against a fresh production build (`npx next start -p 3005`, Chromium/Edge WebGL, authenticated account `danfo_qa_v9@members.theremnantclan.local`, `0` console errors, `0` wallet mutations — `walletBefore: 0`, `walletAfter: 0`, `PUT /api/danfo/career` intercepted):

| # | Required View | Evidence File | Verified Runtime State |
|---|---|---|---|
| 1 | Ground-level normal Lagos asphalt street | [`01_normal_lagos_asphalt_street.png`](01_normal_lagos_asphalt_street.png) | Oshodi Road (`edge_00015`), Danfo moving at `21–25.1 km/h`, worn tarmac with resurfacing patches, double yellow centerline, black-and-white kerbs, open concrete gutters, culvert covers, sidewalks, laterite verges, and buildings on both sides |
| 2 | Wide expressway with multiple visible lanes | [`02_wide_expressway_multi_lane.png`](02_wide_expressway_multi_lane.png) | Agege Motor Road (`edge_02337`, 14 m 4-lane trunk), crisp white dashed lane dividers, solid edge lines, red-oxide BRT lane, painted kerbs, concrete gutters, sidewalks, verges, oncoming Danfo |
| 3 | Complete junction with kerbs, drains & markings | [`03_complete_junction_kerbs_drains.png`](03_complete_junction_kerbs_drains.png) | Oshodi Rd × Apapa–Oworonshoki junction (`-50.97, 100.98`), full junction apron, zebra crossings, white stop lines, black-and-white kerbs, drainage channels, sidewalks, market & commercial frontage |
| 4 | Road passing through Oshodi market environment | [`04_oshodi_market_road.png`](04_oshodi_market_road.png) | Moving Danfo (`24.2 km/h`) driving on real tarmac right beside Oshodi Market stalls, pedestrians, and BRT terminals |
| 5 | Flyover and connected ramps | [`05_flyover_and_connected_ramps.png`](05_flyover_and_connected_ramps.png) | Twin Apapa–Oworonshoki elevated viaducts (`y = 6.2 m`, `edge_00338`, `edge_00975`, `edge_02531`, `edge_02533`), concrete deck slabs, black-and-white Jersey parapets, support piers, and 8 smooth cosine approach ramps |
| 6 | Rainy road with visibly wet asphalt | [`06_rainy_wet_asphalt_road.png`](06_rainy_wet_asphalt_road.png) | Active `heavy_rain` (`activeWeather: "heavy_rain"`, HUD `Heavy Rain`), darkened high-gloss specular wet asphalt, sky-reflective rainwater puddles along gutters & wheel tracks, wet gutters, moving Danfo (`15.1 km/h`) |
| 7a | Aerial continuous road network (Oshodi core) | [`07_aerial_continuous_road_network.png`](07_aerial_continuous_road_network.png) | Full Oshodi Interchange showing 152 continuous joined segments, twin flyovers, terminal loops, BRT corridor, junctions, and developed urban compound ground |
| 7b | Aerial corridor junctions & urban ground | [`08_aerial_corridor_junctions.png`](08_aerial_corridor_junctions.png) | Northwest arterial corridor showing joined multi-lane roads, zebra crossings, stop lines, urban streets, residential blocks, and compound-parcel ground fabric (zero flat beige plane) |

---

## 3. Technical Implementation Summary

### Full-Width Road Network Matching Gameplay Geometry 1:1
- **Canonical Geometry Source:** `public/assets/world/oshodi_v9/oshodi_v9_lanes.json` (same exact V9 `EPSG:32631` dataset used by `realLaneNetwork.ts` for AI traffic, player carriageway clamping, and navigation).
- **Road Mesh Builder:** [`src/games/trc-danfo/game/roads/lagosRoadNetworkMeshBuilder.ts`](../../../../src/games/trc-danfo/game/roads/lagosRoadNetworkMeshBuilder.ts)
  - Generates **152 continuous road segments** (`138,938 m²` total tarmac area, spanning `X: -888.7..568.3 m`, `Z: -583.3..562.7 m`):
    - **23 expressway / trunk / link segments** (dark worn asphalt, 4-lane markings, dedicated red BRT lane on Agege Motor Road, concrete medians on divided carriageways)
    - **41 ordinary urban arterial segments** (`primary`, `secondary`, `tertiary`, double yellow centerlines, white edge lines, resurfacing patches)
    - **88 residential & service streets** (weathered lighter asphalt, heavier crack/patch density, concrete kerbs)
  - **Physical Lagos Road Structure:**
    - Raised 3D painted black-and-white kerbs (expressways & arterials) and concrete kerbs (residential streets)
    - Open concrete drainage gutters with precast concrete culvert cover slabs spaced every ~11 m
    - Raised concrete sidewalks & compacted reddish-brown Lagos laterite/grass verges
    - **67 full junction aprons** with white stop lines + **69 mapped zebra crossings** aligned to road tangents
    - **3 Oshodi bus-terminal loading bays** (Terminals 1, 2, and 3) with yellow box markings
    - **4 elevated flyovers** (`y = 6.2 m`) with concrete deck slabs, Jersey parapets, twin support piers, and **8 cosine-eased approach ramps**
    - **432 tar repair patches & potholes** plus toggleable rainy-season gutter & wheel-track water puddles
  - **Base Ribbon Alignment Fix:** `oshodiTileStreamer.ts` exposes `setSuppressBaseRoadRibbons(true)` to hide the legacy misaligned flat ribbon meshes inside `oshodi_core_base_v9.glb` once `LagosRealTarmacRoadNetwork` mounts — resolving the southern approach asphalt-ribbon mismatch and eliminating z-fighting without modifying any V9 GLB or `.blend` baseline.

### Realistic Asphalt, Wet Weather & Developed Urban Ground Materials
- **Shared Material Set:** [`src/games/trc-danfo/game/roads/lagosRoadMaterials.ts`](../../../../src/games/trc-danfo/game/roads/lagosRoadMaterials.ts)
  - Procedural 512×512 seeded canvas textures with bump maps for 3 asphalt wear tiers (aggregate grain, dark oil/wheel tracks, tar patch seams, micro-cracks), painted black-and-white kerbs, concrete sidewalks, dark drainage channels, and reddish laterite verges.
  - **Dynamic Rainy Season Response:** `updateWeather(isRaining, isHeavyRain)` transitions asphalt roughness (`0.84–0.90 → 0.08–0.16`), metalness (`0.04–0.06 → 0.32–0.44`), dark wet tint, subtle sky-sheen specular emissive, wet gutter reflection, and toggles reflective rainwater puddles visible across road edges and wheel tracks.
  - **Developed Urban Ground:** `makeLagosUrbanGroundTexture()` drives both `TRC_V9_Laterite` and `TRC_V9_Compound_Concrete` (`uvScale: 0.015`) in `proceduralMaterials.ts` & `oshodiTileStreamer.ts`, replacing the flat beige expanse with compound plots, paved courtyards, dark inter-block drainage alleys, laterite yards, and tropical green lots.

### Performance Budget
- Entire 152-segment road network + kerbs + gutters + covers + sidewalks + verges + medians + flyovers + ramps + junctions + zebra crossings + terminal bays + potholes + wet puddles merges into **17 static draw calls** (`63,746` triangles total), `castShadow = false`, shared procedural textures/materials, and full cleanup on `dispose()`.

---

## 4. Verification Summary

- **Full Vitest Suite (`npm test`):** `272 passed | 1 skipped (273)` — `1,847 passed | 15 skipped (1,862)` (including all 55 TRC Danfo tests across 4 files, with dedicated road-network geometry/elevation/weather/draw-call assertions in `roadLanesAndCollision.test.ts`).
- **TypeScript (`npm run lint` / `tsc --noEmit`):** `0` errors.
- **Fresh Production Build (`npm run build`):** Succeeded (`225/225` routes compiled cleanly after all final edits).
- **Live Authenticated Verification Telemetry:** [`verification_meta.json`](verification_meta.json) (`lanesJsonStatus: 200`, `v9BaseStatus: 200`, `consoleErrorCount: 0`, `walletMutated: false`).
