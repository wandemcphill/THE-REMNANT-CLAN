# TRC Danfo — Multi-Phase Transformation Final Acceptance Evidence

Live authenticated visual acceptance captures and runtime telemetry for the TRC Danfo multi-phase development programme (`Phases 0–11`).

## Contact Sheet
![Final Programme Acceptance Contact Sheet](contact_sheet.png)

## Captured Views (`1280×720`, Authenticated Edge WebGL)

| # | File | Verified Feature | Telemetry |
|---|---|---|---|
| 1 | [`01_urban_street_poles_kiosks.png`](01_urban_street_poles_kiosks.png) | Moving Yellow Danfo on urban asphalt street with kerbs, drains, sidewalks, streetlights, trees, painted kiosks & fascia bands | `18.6 km/h`, `yellow_danfo`, `clear`, `0` console errors |
| 2 | [`02_korope_expressway_moving.png`](02_korope_expressway_moving.png) | White Korope on expanded Agege Motor Road multi-lane corridor with red BRT lane, power poles & sagging overhead cables | `white_korope`, `clear`, `656` draw calls |
| 3 | [`03_keke_rainy_wet_tarmac.png`](03_keke_rainy_wet_tarmac.png) | Moving Keke Napep in Heavy Rain on dark glossy wet asphalt & reflective puddles | `9.8 km/h`, `keke_napep`, `heavy_rain` |
| 4 | [`04_expanded_osm_map_modal.png`](04_expanded_osm_map_modal.png) | Opaque Interactive Lagos Map displaying the real **482-segment (`67.38 km`) EPSG:32631 OSM corridor**, 13 real OSM bus stops, `FASTEST / SHORTEST / LOW TRAFFIC`, honest `SIMULATED TRAFFIC` badge & Road Challenge launcher | `MEASURED EPSG:32631` verified |
| 5 | [`05_oshodi_market_stalls_life.png`](05_oshodi_market_stalls_life.png) | Moving Danfo through Oshodi Market surrounded by canopies, stalls, commuters, traffic lights & overhead cables | `23.9 km/h`, `yellow_danfo`, `379` draw calls |
| 6 | [`06_aerial_expanded_482_osm.png`](06_aerial_expanded_482_osm.png) | Aerial overview of expanded `±1,000 m` (`4.0 km²`) continuous Lagos OSM road network, flyovers, terminals & developed urban compound ground | `503` draw calls, `599,941` tris |

## Key Measured Telemetry ([`verification_meta.json`](verification_meta.json))

- **Road Network (`v10_expanded_r1`):** `482` segments (`152` V9 core preserved + `330` real OSM ways), `67.38 km` measured EPSG:32631 length, `465,533 m²` asphalt, `181` junction aprons, `69` zebra crossings, `4` flyovers, `8` ramps, `2,608` patches/potholes — **`17` static draw calls**.
- **Urban Environment:** `379` streetlights, `1,284` power poles, `896` overhead cable spans, `84` traffic lights, `6` directional gantry signs, `271` commercial kiosks, `47` market stalls, `398` compound walls, `2` checkpoint booths, `336` tropical trees, **`0` road-clearance violations** — **`26` draw calls** (`93,400` tris after `560 m` detail-radius trim).
- **APIs Verified:** `/api/danfo/conditions` (`200`, honest `SIMULATED` provenance, `visibilityM: 95` in Heavy Rain), `/api/danfo/races` (`200`, `roomCode: AH7T8Z`, `persistenceMode: server_memory`, `hasSimulatedAiFlag: true`).
- **Safety:** `consoleErrorCount: 0`, `walletMutated: false` (`walletBefore: 0`, `walletAfter: 0`), `usedJsHeapMb: 99 MB`.
