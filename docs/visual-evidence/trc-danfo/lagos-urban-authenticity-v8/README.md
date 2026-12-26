# TRC Danfo — Lagos Urban Authenticity V8 Visual Evidence

**Branch:** `feat/danfo-playable-release-1`  
**Blender Source:** `C:\TRC-DANFO-Geodata\prepared\blender_export\oshodi_core_lagos_world_v8.blend` (V3–V7 preserved)  
**Exported Assets:** `public/assets/world/oshodi_v8/` (`oshodi_core_base_v8.glb` `7784.3 KB`, 115 LOD0 + 115 LOD1 building tiles, `oshodi_v8_streaming_manifest.json` `version: "v8"`, `oshodi_v8_nav.json` `version: "v8"`).  
**Performance Baseline Comparison (Live `/danfo`, foreground Edge WebGL):**

| Metric | V7 Baseline | V8 Release |
|---|---|---|
| `totalRenderedTriangles` | `1,534,077` | `1,606,269` (+4.7%) |
| `webglDrawCalls` | `761` | `823` |
| `visibleMeshCount` | `1,326` | `1,384` |
| `loadedBuildingTileCount` | `13` (4 LOD0 + 9 LOD1) | `12` (4 LOD0 + 8 LOD1) |
| `foregroundFps` | not sampled | `16.2 FPS` (Edge WebGL) |
| `manifest.version` / `nav.version` | `v7` / `v6` (mismatch) | `v8` / `v8` (fixed) |

## Directory Contents
- `before/` — 13 V7 gameplay baseline screenshots.
- `blender/` — 8 Blender EEVEE reference renders from `oshodi_core_lagos_world_v8.blend`.
- `gameplay/` — 15 live `/danfo` gameplay screenshots covering Aerial Oshodi, Terminals 1–3 & loading bays, Residential compounds, Commercial street, Dense market & interior aisle, Flyover/skybridges, Driving chase cam, Roadside businesses, Passenger queues, and Architectural close-up.
- `comparison/` — 10 side-by-side V7 Before vs V8 After comparison sheets.
- `contact-sheets/` — `contact_sheet_gameplay_v8.png` and `contact_sheet_blender_v8.png`.

## Key V8 Fixes & Additions
1. **Removed Camera-Blocking Overhangs:** Relocated `TRC_RedLine_Station_v8_Provisional` onto its verified railway platform (`x = -15..15, y = -39..39`, freeing the player spawn corridor `(0, 0, 85)`), removed the legacy floating terminal `roofTrussGeo` (`y = 16.7`) and duplicate canopy in `oshodiTileStreamer.ts`, and hid 3 floating V5 streetlights (`Streetlight_10`, `Streetlight_11`, `Streetlight_44`).
2. **Sleek Connected Skybridges (`TRC_Skybridges_v8_Provisional`):** Rebuilt elevated pedestrian skybridges at `z = +7.4m` clearing the `z = +5.5m` flyover with continuous truss screens and stair towers.
3. **Expanded V8 Asset Library (17 new assets, 48 total with V7):** `V8_Lagos_Duplex`, `V8_FaceMe_Compound`, `V8_Residential_4Storey_Detailed`, `V8_Shopping_Complex`, `V8_Restaurant_Buka`, `V8_Corner_Shop_Pharmacy`, `V8_Market_Stall_Produce`, `V8_Market_Stall_Fabric`, `V8_Market_Permanent_Shop`, `V8_Market_Food_Stall`, `V8_Power_Transformer`, `V8_Traffic_Light_Gantry`, `V8_Tropical_Tree_Broad`, `V8_Danfo_Orange_Variant`, `V8_SUV_Lagos`, `V8_Delivery_Van_White`, and `V8_Pedestrian_Hawker`.
4. **Dense Multi-Aisle Oshodi Market (`TRC_Oshodi_Market_Dense_v8`):** Replaced sparse V7 tables with permanent lock-up shop rows, 75+ varied produce/fabric/food/tarp/umbrella stalls, delivery vans, refuse skips, seated vendors, shoppers, and head-tray hawkers.
5. **Metadata Consistency Fix:** Fixed `oshodi_v8_nav.json` `version` from `"v6"` to `"v8"` while keeping all EPSG:32631 coordinates, 3 terminals, 49 bus stops, and 115 tile bounds unchanged.
