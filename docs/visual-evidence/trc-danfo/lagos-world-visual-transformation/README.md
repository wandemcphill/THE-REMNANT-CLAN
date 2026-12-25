# TRC Danfo — Lagos World Visual Transformation (V7) Visual Evidence

**Branch:** `feat/danfo-playable-release-1`  
**Blender Source:** `C:\TRC-DANFO-Geodata\prepared\blender_export\oshodi_core_lagos_world_v7.blend` (V3, V4, V5, and V6 baselines preserved)  
**Exported Assets:** `public/assets/world/oshodi_v7/` (`oshodi_core_base_v7.glb`, 115 LOD0 + 115 LOD1 building tiles, `oshodi_v7_streaming_manifest.json`, `oshodi_v7_nav.json`)  
**Runtime Telemetry (`/danfo`, foreground Edge WebGL):** `baseLoaded: true`, `loadedGlbCount: 14`, `loadedBuildingTileCount: 13` (4 LOD0 + 9 LOD1), `visibleMeshCount: 1326`, `totalRenderedTriangles: 1534077`, `webglDrawCalls: 761`, `distanceBetweenPlayerAndV5World: 0`.

## Directory Structure

- `before/` — Original 10 V6 baseline gameplay screenshots (`01_aerial_oshodi.png` .. `10_roadside_businesses_bus_stops.png`).
- `blender/` — 6 Blender 3D EEVEE reference renders from `oshodi_core_lagos_world_v7.blend`.
- `gameplay/` — 13 live `/danfo` gameplay screenshots (10 matching numbered views + 3 close-ups of Terminal 1 bays, Oshodi Market, and Core Architecture).
- `comparison/` — 10 side-by-side Before (V6) vs After (V7) comparison sheets.
- `contact-sheets/` — Overview contact sheets (`contact_sheet_gameplay_v7.png`, `contact_sheet_blender_v7.png`).

## Key Visual Transformations

1. **Oshodi Terminals 1, 2 & 3 (`TRC_Interchange_v7`)**: Replaced the giant featureless dark-blue `Terminal_*_Massing` blocks with articulated multi-zone transport terminals featuring concrete/terracotta/teal structural piers, tinted glass concourses, clerestory roofs, covered BRT loading bay canopies, docked BRT buses, and illuminated `OSHODI BRT TERMINAL 1/2/3` signage.
2. **Eliminated Ground-Level White Road-Crossing Strips**: Identified `RefMarker_T1_T2_Bridge_Corridor`, `RefMarker_T2_T3_Bridge_Corridor`, and `RefMarker_T3_RedLine_Connection` from V2/V3 as the unhidden white strips crossing roads, hid them, and replaced them with elevated `TRC_Skybridges_v7_Provisional` (`z = +6.4m`) and `TRC_RedLine_Station_v7_Provisional`.
3. **Flyovers & Ground Layering**: Added asphalt flyover deck (`TRC_V7_Flyover_Deck_Asphalt`) and concrete Jersey parapets (`TRC_Flyover_Parapets_v7_Provisional`), darkened road asphalt & sidewalks, and replaced raw brown laterite patches in the core with urban paving (`TRC_Oshodi_Urban_Paving_v7`), compound concrete, and grass medians.
4. **3D Architectural Library (`TRC_Asset_Library_v7`)**: Built 14 multi-part building types (Lagos bungalows, compound houses, 2–4 storey residential blocks with balconies/ACs/water tanks, commercial plazas, street shop rows with shutters, market halls, mechanic workshops, petrol stations, schools, religious buildings, warehouses) and diversified wall & roof materials across all 115 LOD0/LOD1 building tiles.
5. **Busy Lagos Markets & Street Activity**: Populated Oshodi with 45+ varied market stalls and umbrellas, market halls, kiosks, refuse skips, bus shelters, streetlights, electric poles, multi-variant Danfo buses (`V7_Danfo_VW_T3`, `V7_Danfo_Hiace`), BRT buses, Kekes, Okadas, sedans, trucks, and articulated pedestrians/vendors merged into batched meshes to keep draw calls low.
