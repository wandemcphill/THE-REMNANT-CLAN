# JAPA Asset Acquisition and Management Pipeline

## Purpose

Permanent asset library for JAPA inside TRC: acquire, validate, organise, optimise, version, and supply real 3D assets to the Three.js runtime used by TRC Danfo (and future JAPA scenes).

## Stack

- Runtime renderer: Three.js 0.187 (`src/games/trc-danfo`)
- Runtime format: GLB via `GLTFLoader`
- Catalogues: JSON under `src/lib/japa/catalog/`
- Pipeline CLI: `scripts/japa/`
- Staging (gitignored): `japa/staging/`
- Licence evidence: `japa/evidence/`
- Approved runtime files: `public/japa/runtime/` (kept outside the Danfo `public/assets` junction)

## Pipeline stages

1. Discover from an approved source (Poly Haven API first)
2. Record metadata and licence evidence
3. Download through permitted methods only
4. Save original to `japa/staging/`
5. Checksum (SHA-256)
6. Validate geometry/materials (Node + Three.js / glTF-Transform)
7. Convert/optimise to GLB when needed
8. Check scale, orientation, materials
9. Measure complexity and size
10. Optimise runtime copy without destroying quality
11. Optional LOD / collision (when tooling supports)
12. Mark approved / rejected / awaiting review
13. Publish to `public/japa/runtime/` and update catalogues
14. Consumers resolve by stable ID (`resolveAsset`)

## Commands

```bash
npm run japa:ingest -- --source polyhaven --id <polyhaven_slug>
npm run japa:ingest -- --source quaternius --id japa.automobile.quaternius_taxi
npm run japa:ingest -- --source mint --id low-poly-warehouse
npm run japa:validate -- --asset <japa.asset.id>
npm run japa:publish -- --asset <japa.asset.id>
npm run japa:pilot
npm run japa:register-inherited
npm run japa:verify
```

Runtime URLs are served from `public/japa/runtime` → `/japa/runtime/...` (kept outside the Danfo `public/assets` junction).

## Rules

- No paid purchases without explicit approval
- No scraping behind access controls
- Unverified assets stay in `quarantine.catalog.json`
- Inherited Danfo GLBs/FBX are `inherited_awaiting_review` until provenance is confirmed
- Do not put 3D binaries in Supabase `trc-media`
