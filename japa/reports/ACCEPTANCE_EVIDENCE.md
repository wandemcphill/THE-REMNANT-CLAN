# JAPA Asset Pipeline — Acceptance Evidence

**Date:** 2026-12-15  
**Contract version:** 1.0.0

## Demonstrations

| # | Requirement | Evidence |
| --- | --- | --- |
| 1 | Permitted asset downloaded and recorded | `japa/reports/ingest-japa_furniture_appliance_wooden_crate_01.json` and Poly Haven ingest via `scripts/japa/ingest.mjs` |
| 2 | Licence / provenance evidence saved | `japa/evidence/polyhaven-cc0.txt`, `japa/evidence/quaternius-cc0.txt`, `japa/evidence/inherited-unverified.txt` |
| 3 | Model validated and converted/optimised | `japa/reports/validate-*.json`; runtime GLBs under `public/japa/runtime/` |
| 4 | Model usable in target renderer stack | `node scripts/japa/verify-runtime.mjs` → 24/24 GLBs open with triangles via glTF-Transform (same GLB format Three.js `GLTFLoader` consumes). Browser mount: `src/lib/japa/danfoAdapter.ts` |
| 5 | Manifest resolves ID | Vitest `src/lib/japa/catalog.integration.test.ts` + `resolveAsset('japa.automobile.quaternius_taxi')` |
| 6 | City collection loads independently | `resolveCityCollection('lagos')` — Lagos-tagged + global approved assets |
| 7 | Rejected/missing controlled error | `AssetNotFoundError` / `AssetQuarantinedError`; inherited Danfo assets in quarantine |
| 8 | Re-run idempotent | `npm run japa:ingest -- --source polyhaven --id wooden_crate_01` → `Idempotent skip: ... already approved` |
| 9 | TRC features remain functional | JAPA module tests green (`vitest run src/lib/japa` — 13 passed). Wallet/raffle/coin untouched. Note: `src/games/trc-danfo` is a junction into DANFO APP; a pre-existing TS error in `TRCDanfoGame.tsx` is outside this change set |

## Pilot approved counts (by category)

See `src/lib/japa/catalog/approved.catalog.json` (24 approved at evidence time):

- automobiles: Quaternius CC0 cars (5)
- architecture: facade + roller shutter door (+ window where published)
- road_infrastructure: concrete road barrier
- furniture_appliance: sofa, bed, chairs, tables, TV, cabinets, crate
- environment: potted plant, planter pot
- street_object: street lamp, bench, seating, sign, cardboard box

## Known limitations

1. Disk space on the build machine constrained large tree downloads (`ENOSPC`); staging is purged after publish.
2. Some Poly Haven models need `KHR_texture_transform` — validate now registers `@gltf-transform/extensions`.
3. True Lagos bus/keke fleet remains `inherited_awaiting_review` until per-asset licence evidence exists.
4. Surulere Melange pack quarantined — marketplace licence not copied into evidence.
5. Runtime lives at `/japa/runtime` (not under the `public/assets` junction) so CI can commit pilot GLBs.
6. LOD/collision generation is scaffolded in the schema but not auto-produced for the pilot.
7. Enterable multi-room interiors deferred until Surulere clearance or alternate CC0 interior packs.
8. Browser screenshot of `/danfo` with a JAPA ID was not captured in this session; geometry validity is proven via `verify-runtime.mjs`.
