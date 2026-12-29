# TRC Boxing character A/B prototype

## Scope

This prototype lives at `/games/boxing/character-lab` on the
`feat/boxing-character-ab-prototype` branch. It is intentionally not linked
from the normal Boxing hub and does not change the production fighter resolver,
the match engine, the production asset provider, or the female character.

## Models under test

- Current: `/assets/boxing/characters/boxer_male_ara.glb`
- Alternative: `/assets/boxing/characters/boxer-rigged.glb`

The viewer measures the skinned model bounds and normalises both displayed
characters to 1.82 m so visual proportions can be compared under the same
camera and lighting. The alternative GLB has metre-sized skinned vertices under
a 0.01-scaled Armature parent. The lab removes that redundant parent scale in
the isolated clone, restores a metre-space identity bind matrix and re-poses
the 24-joint rig. The original GLB file is not modified. The displayed scale
and final world bounds are reported in the browser diagnostics.

## Animation test

The left model plays the source clip directly. The right model uses
Three.js `SkeletonUtils.retargetClip` with an explicit mapping from target
bone names to source Ara3D bone names:

- `Spine02 -> Spine` (lower trunk)
- `Spine01 -> Spine1` (middle trunk)
- `Spine -> Spine2` (upper trunk)
- `neck -> Neck`
- The other matching names are mapped directly.

The spine aliases are intentionally based on rest-pose anatomical height:
the alternative labels its spine chain in the reverse numeric order from Ara3D.
Mapping only by matching numeric suffixes would rotate the torso segments out
of anatomical order.

The alternative has 24 joints. The profile is expected to map 22 of them;
`head_end` and `headfront` have no corresponding source joints. Source-only
jaw, eye and finger joints are omitted rather than fabricated. The viewer
reports a retarget failure if the library throws or emits no target tracks.

The 21-clip test set covers guarded idle, single punches, multi-punch
combinations, head/body hooks, uppercuts, advancing footwork, dodge movement,
high/low defensive blocks, knockdowns in both directions, recovery from both
floor positions and victory. The lab cross-fades between selected clips so
the two fighters do not snap between animations. Retargeted `Hips.position`
tracks preserve vertical bob but are anchored horizontally to the target
fighter's bind-pose slot; the authoritative ring movement system owns X/Z
fighter movement. Chromium also tests idle-to-jab and jab-to-high-left-block blends, checking
both action weights, finite target-bone transforms and that the alternative
remains in its right-side comparison slot. This checks basic combat and presentation paths, but does not prove
production-ready movement, contact timing or deformation quality.

## Known gaps that remain out of scope

- Production collision code still expects the current torso/head bones.
- The A/B lab now attaches the existing TRC left/right glove pack to both rigs'
  hand bones so fit and wrist alignment can be judged. Production glove
  customization, cosmetic variants and entrance-robe skinning still need
  separate integration work.
- The commercial-use licence for the alternative model has been approved.
- The 24-joint rig still lacks independent finger, jaw and eye joints. Hand
  gripping, guard shape and facial articulation remain visible quality gaps.
- A human visual review is still required for hand deformation, shoulder
  deformation, skin shading, face detail, clipping and gameplay contact.
- No production asset or runtime route is changed by this prototype.

## Automated browser comparison

The Boxing branch workflow runs `scripts/assets/verify-boxer-ab-browser.mjs` in Chromium with SwiftShader. It loads both real GLBs, normalises their displayed height, draws them under the same lighting, and attempts to retarget 21 existing clips spanning guarded idle, punch combinations, hooks, uppercuts, footwork, defensive blocks, knockdowns, recovery and victory. Each sample must move at least one expected mapped combat joint. It fails the job if any selected clip produces no relevant moved target bones or if the two meshes are not rendered.

The workflow loads the actual `gloves_pack.glb` and attaches its left/right
nodes to each fighter's `LeftHand` and `RightHand` bones. Each glove is fitted
to a 0.19 m longest world-space dimension after attachment, compensating for
the two skeletons' different world scales. The comparison stills show both
characters in the fighting-idle stance rather than dissimilar authoring bind
poses. The browser test fails if either fighter loses a glove or either
glove's measured world size falls outside 0.17–0.21 m. It uploads a
`trc-boxing-character-ab` artifact containing desktop and mobile screenshots. The 390px mobile pass
uses vertically stacked full-character panels (Ara3D above, alternative below),
then verifies the efficiency profile (1.0× pixel ratio, dynamic shadows off,
30 FPS render target) and repeats the mesh visibility, glove attachment and
retarget checks. This is a CI render check, not a substitute for checking the interactive lab on a real mid-range mobile GPU.

## Alternative rig skin-weight inspection

The Boxing branch workflow also runs
`scripts/assets/inspect-boxer-rig-skinning.mjs` against the committed
`boxer-rigged.glb`. It reads the embedded glTF JSON and binary chunks without
rewriting the source asset, reports every skin joint and skinned mesh, detects
finger-specific joints, and calculates the number of uniquely weighted
vertices and influence weight carried by each joint. It also checks that skin
weights are approximately normalized and that joint indices are valid.

The current report confirms that the alternative GLB has one skinned node,
one skinned mesh with 171,483 weighted vertices, a 24-joint skin, two hand
anchors, and no finger-specific joints. Every weighted vertex sums to
approximately 1 (observed range 0.9998–1.0002), the mesh uses up to four
influences per vertex, and the audit found no invalid joint indices. This
distinguishes a structurally valid skin from a rig that has individual finger
controls.

The TRC glove pack is a separate static accessory GLB: it contains left/right
glove nodes with three geometry primitives apiece and no skin. The comparison
lab therefore includes a “Show TRC gloves” toggle so reviewers can inspect the
underlying hand shape as well as the glove fit. Its live coverage panel reports
the alternative's hand, finger, jaw/eye and glove-skinned-mesh counts.

The report is uploaded as the
`trc-boxing-alternative-rig-skinning` workflow artifact. Its purpose is to
establish whether the hand vertices contain enough spatial and weighting
information for a controlled finger-rig extension. It does not claim to add
finger deformation; new joints and vertex weights would need a separate
asset-generation step and visual validation before the alternative could be
considered for production.

## Existing TRC rig reference

The repository also contains `boxer_male_base.glb`, a separate legacy male
base mesh with a 66-joint skin including 40 finger-named joints. It is much
lighter than the high-detail alternative (9,269 vertices and 15,608 triangles
across 12 primitives), and the production male resolver does not select it:
the live male fighter uses `boxer_male_ara.glb`. The legacy asset is useful as
a reference for finger-chain hierarchy and hand-bone orientation, but it is
not a drop-in replacement or a safe automatic weight donor for the
`boxer-rigged.glb` mesh.

The existing TRC Boxing rig builder also confirms that the current core
boxing clip set has no finger-scale tracks and tucks its open finger chains
inside the gloves. Therefore the alternative's missing finger joints are a
future bare-hand/gesture capability gap; they do not by themselves invalidate
the current gloved punch, guard, knockdown and recovery animations.

## Isolated Blender finger-rig experiment

The script at blender/boxing/rig_alternative_boxer_fingers.py is an isolated
experiment that imports the high-detail alternative and the repository's
legacy 66-joint male base into Blender. It uses the legacy model only as a
finger-chain and bone-position reference. The high-detail alternative's own
mesh remains the experimental output mesh.

The current experiment positions finger segments from the legacy bone chains,
then derives influence weights from the alternative's own hand geometry and
the distance to the mapped finger-bone capsules. It retains the original
hand-bone weight as the remainder and verifies skin-weight normalization.

The report includes per-digit transfer coverage, segment-to-surface proximity,
root-pivot spread, skin-weight integrity and per-finger deformation under a
controlled 0.32-radian test. The experiment has a hard quality gate: maximum
finger-region displacement must stay below 6 cm, mean displacement below
3 cm, transfer coverage must exceed 30%, and the 95th-percentile distance
from target hand vertices to mapped finger capsules must be no more than
3 cm. When any gate fails, Blender writes a diagnostic report marked
no_go_requires_manual_blender_weight_paint and deliberately does not export
a GLB. Only a passing result can emit a separate review GLB.

The latest capsule-weighting diagnostic did not meet the quality gate. It
matched only about 18.5% of the left strong-hand vertex set to finger capsules,
and controlled root rotations still displaced some assigned vertices by
13–32 cm. Those results are not suitable for visual or production use. The
next credible step is manual hand-region and vertex-weight work on the
high-detail target mesh, using the legacy rig for bone placement reference.

When the quality gate fails, the Blender CI job uploads both the JSON
diagnostic report and a separate editable Blender weight-paint workspace. The
workspace opens on the high-detail alternative in Weight Paint mode, retains
the original alternative hand weights in a hidden backup collection, and keeps
the legacy finger rig in a separate hidden reference collection. The
automatically seeded finger weights are marked as diagnostic starting points,
not accepted weights. A second Blender process reopens the saved file and
checks the target mesh, all 30 finger groups, 54-bone armature, original-weight
backup, hidden legacy reference, instructions text and armature modifier before
the workspace artifact is considered valid. The artist can paint and validate
each digit without re-importing the assets or losing the original skinning.

After painting, run the manual validator from the repository root:

```bash
blender --background artifacts/boxer-finger-weight-paint-workspace.blend \
  --python-exit-code 1 --python blender/boxing/validate_manual_finger_weights.py
```

validate_manual_finger_weights.py checks that all 30 segment groups contain
painted vertices, at least 30% of each original hand region has finger weights,
all skin influence sums stay within 0.025 of one, no vertex has more than four
active influences, and all 10 finger roots deform within the existing 6 cm
maximum / 3 cm mean displacement limits. It writes a detailed JSON report.
A review GLB is exported to a new artifact only when every check passes. Failed
checks produce a no_go_manual_paint_required report and no GLB. Existing review
files and both source GLBs are never overwritten. Use -- --output <new-file.glb>
--report <report.json> after the Blender script path to select custom locations.

The original boxer-rigged.glb, boxer_male_base.glb, Ara3D production model and
production fighter resolver are never rewritten or switched by this job.

## Completed 30-bone manual finger rig (review build — V4)

The completed experimental rig is built reproducibly from the untouched
baseline workspace (`artifacts/boxer-finger-weight-paint-workspace.blend`) by
`blender/boxing/build_manual_finger_rig.py`, validated and exported by the
strengthened `blender/boxing/validate_manual_finger_weights.py`, and kept
strictly isolated from live production assets and `/games/boxing/character-lab`
until human visual review approves it.

### Root causes resolved from the prior 13–32 cm diagnostic failure

1. Importing `boxer-rigged.glb` auto-activated the `"run"` action, twisting
   the arms/hands asymmetrically during PCA registration. The builder clears to
   the symmetric REST pose before fitting while preserving `"run"` and `"walk"`
   actions (with rescaled metre-space location curves).
2. Raw vertex coordinates are stored in centimetres (`0..180 cm`) beneath
   `Armature.scale = (0.01, 0.01, 0.01)`, while the earlier height helper read
   `Y` (depth) instead of `Z` (height). The builder bakes `0.01` cleanly into
   metre space (`Armature.scale == (1, 1, 1)`, `mesh.scale == (1, 1, 1)`,
   height `1.800 m` Z-up).
3. glTF import splits vertices along UV seams. Coincident split vertices
   (`< 0.05 mm`) are welded to identical weights after smoothing so no seam
   cracks occur during curling.
4. Dark AO crease shadows inside the free inter-digit clefts (`z < 0.888 m`)
   previously dipped below the bare-skin vs red-wrap `G/R` texture threshold
   (`0.36`), pinning isolated crease vertices to `Hand: 1.0`. Treating
   `x_abs > 0.543 && z < 0.888` as bare skin, expanding the thumb wrap-rim band
   down to `z = 0.892 m`, dampening tight inter-digit web-bridge vertices softly
   to `Hand`, and running 7 intra-digit Laplacian smoothing passes eliminated
   sawtooth cuff tearing and thumb/knuckle seam spikes.

### Anatomical fitting, weighting, and pose assets

- All 30 bones (`Left`/`Right` × `Thumb`/`Index`/`Middle`/`Ring`/`Pinky` ×
  `1`/`2`/`3`) are fitted independently per hand from actual vertex
  cross-sections, with `Hand -> Digit1 -> Digit2 -> Digit3` parenting,
  `use_deform = True`, and palmward bone-roll alignment so `+rotation_euler.x`
  curls each digit naturally into the palm (and thumb diagonally in opposition).
- Bone lengths match adult human male proportions within `0.1–0.5 mm` between
  independently fitted hands (e.g. Middle `4.34 / 3.02 / 2.72 cm` Left,
  `4.39 / 3.06 / 2.75 cm` Right; Pinky `2.69 / 1.87 / 1.69 cm` Left,
  `2.70 / 1.88 / 1.70 cm` Right).
- All 30 finger groups contain `281–673` weighted vertices; non-hand body
  weights match the protected original backup bit-for-bit (`0` mismatches).
- Ten reproducible named pose actions are authored in
  `artifacts/boxer-finger-weight-paint-complete.blend`:
  `pose_open_hand`, `pose_relaxed_natural`, `pose_partial_curl`,
  `pose_closed_fist`, `pose_thumb_opposition`, `pose_thumb_touch_index`,
  `pose_index_extended`, `pose_indep_middle_ring_pinky_curls`,
  `pose_wide_spread`, and `pose_boxing_guard_closed_fists` (world-aimed arms
  holding closed fists cleanly at chin height).

### Strengthened validation gates and V4 results

All existing hard thresholds remain unchanged (`0.060 m` max displacement,
`0.030 m` mean displacement, `0.30` minimum hand coverage, `0.025` weight-sum
tolerance, `4` max active influences). New checks enforce bone hierarchy/scale,
all 30 individual segment rotations, neighbor-digit isolation (`<= 0.0025 m`),
coincident UV-seam consistency (`<= 0.005`), and fresh-scene GLB re-import
verification (`--verify-glb`).

- Pre-export status: `passed_review_glb_exported` (`10/10` checks passed)
- Re-import status: `passed_reimport_verified` (`11/11` checks passed,
  `armScale = [1, 1, 1]`, `meshScale = [1, 1, 1]`, `54` joints, `30` finger
  joints, `13,290,672` bytes)
- Hand coverage: Left `33.34%` (`4,527 / 13,580`), Right `33.45%`
  (`4,674 / 13,974`)
- Spatial-fit p95 reference: Left `1.80 cm`, Right `1.89 cm` (target `<= 3.00 cm`)
- Weight integrity: max sum error `0.000180` pre-export / `1.46e-7`
  post-reimport (`0 / 171,483` out of tolerance); max influences `4`
- UV seams: `1,618` coincident seam groups checked, `0` mismatched (`0.0` diff)
- Root deformation (`0.32 rad`): `2.06–3.32 cm` max, `0.84–1.72 cm` mean,
  `0.000000 m` pivot drift across all 10 roots
- Segment deformation (`0.32 rad`): `30/30` passed (`0.60–3.32 cm` max,
  `0.26–1.72 cm` mean), `0` neighbor-isolation failures
- Stretched-edge check (full fist / opposition): `thumb_opposition` worst edge
  `0.81 cm` (`15` minor edges), `closed_fist` worst edge `1.15 cm`

Compact reports and evidence stills live under
`docs/engineering/reports/boxer-fingers/`. Binary `.blend` and review `.glb`
artifacts are produced locally and uploaded by CI (`trc-boxing-finger-rig-diagnostic`),
not committed to git.

## Completed V8 runtime deliverable (smoothed almond eyelids + clear upper/lower teeth + open-finger MMA gloves)

Building directly on the validated V4 30-bone manual finger rig, V5 bone-local
glove alignment, V6 57-joint facial + skinned-glove pipeline, and V7 eyeball /
oral-cavity anatomy, V8 closes all three remaining visual/glove notes on
`feat/boxing-character-ab-prototype` — without touching Ara3D, live production
boxing assets, or the three protected source GLBs (`boxer-rigged.glb`,
`boxer_male_base.glb`, `gloves_pack.glb`).

1. **Smoothed almond eyelid rims (`LeftEye`: `44` rim edges, `RightEye`: `48` rim edges) + glossy eyeball spheres (`char1_eyes`)**
   - `blender/boxing/upgrade_boxer_v7_face_and_gloves.py` opens both eye
     apertures at the exact UV-measured scan coordinates (`cz = 1.6790 /
     1.6791`, `rx = 0.0094`, `rz = 0.0040`), subdivides long rim edges
     (`> 1.1 mm`), groups coincident UV-seam duplicates, projects rim vertices
     radially onto the smooth mathematical almond contour, and gently relaxes
     1-ring exterior vertices — eliminating the ~1 mm jagged lower-lid edge
     triangles in extreme 5 cm macro side-gaze close-ups.
   - Extrudes smooth inward eyelid rim walls (`eyelid_inner`, `Head: 1.0`) and
     seats two 32×24 UV spheres (`738` verts each, radius `12.4 mm`) behind the
     smoothed rim planes (`apexY = -0.0877 / -0.0869`).
   - Texture: packed `1024×1024` sRGB procedural dark espresso-hazel iris +
     softly shaded warm off-white sclera PNG (`trc_boxer_eye_hazel.png`,
     `roughness = 0.05`, `Coat Weight = 1.0`).
   - Re-seats `LeftEye` / `RightEye` bone hubs at the exact sphere centers,
     supporting wide **`±0.32 rad` yaw** (`±18.3°`, `3.96 mm` cornea travel)
     and **`±0.22 rad` pitch** (`±12.6°`, `2.73 mm` travel).
2. **Clearly readable upper & lower dental arches + pink tongue (`char1_mouth`)**
   - Splits the exact UV-measured horizontal lip crease via
     `bmesh.ops.split_edges` (`21` split edges, zero deleted face area → `0 mm`
     gap at `face_neutral`) and extrudes thick upper/lower inner-lip mucosa
     walls (`oral_mucosa`), angling the lower-lip mucosa wall downward
     (`-5.2 mm`) so it never occludes the lower teeth during wide shouts.
   - `char1_mouth` (`1,272` vertices: `656` `Head`, `616` `Jaw`) includes a
     sealed dark oral cavity & throat backing tucked behind the cheek skin
     (`y <= -0.080`), sculpted upper & raised/advanced lower 10-tooth ivory
     dental arches (`z = 1.6054`, `y = -0.1024`), gum ridges, lifted pink
     tongue (`z = 1.6005`, `y = -0.088`), and subtle warm inner-mouth bounce
     (`0.14` enamel / `0.08` mucosa).
   - Splits `Jaw` weights strictly along the mouth crease (`915` painted on
     `char1`, `900` >0.05) with rounded oval corner falloff, unlocking a wide
     **`0.24 rad` (`13.8°`) fierce boxing shout** (`2.62 cm` chin drop,
     `0.0 m` body leak) where both upper and lower dental arches and the tongue
     read clearly, plus a tight `-0.025 rad` clench.
3. **Two finger-skinned glove packs: 14oz Boxing (`gloves_fitted_alt.glb`) + 4oz Open-Finger MMA (`gloves_mma_alt.glb`)**
   - **14oz padded boxing gloves** (`public/assets/boxing/lab/gloves_fitted_alt.glb`, `183,688` B): `0.42` dome / `0.50` thumb flexion (`60/30/10` MCP-biased phalanx hinge), `100%` wrist-locked blue-grey cuff + gold Velcro strap, `6.70 / 6.19 cm` curl displacement across `673 / 672` moved vertices (`15` weighted groups, `<= 4` influences).
   - **4oz open-finger MMA gloves** (`public/assets/boxing/lab/gloves_mma_alt.glb`, `306,092` B): `mma_glove_left_skinned` & `mma_glove_right_skinned` (`2,454` verts each, `3` TRC materials `glove_leather` / `glove_cuff` / `glove_trim`, `6` weighted groups) built in the exact anatomical `(e_dorsal, e_long, e_lat)` hand frame measured from real `char1` knuckles & skin — wrist-locked slate-blue cuff + gold Velcro strap (`100%` `Hand`), sculpted open-palm 4oz dorsal knuckle pillow, 4 snug independent open-finger stalls (`Index1`–`Pinky1`) + smooth plump knuckle caps leaving `Digit2–3` bare fingertips 100% free, and an independent padded thumb guard (`Thumb1`). Verified `3.08 / 3.17 cm` independent index-stall travel with `0.0 m` pinky-stall neighbor leak.
   - `BoxerComparisonLab.tsx` and `verify-boxer-ab-browser.mjs` load both glove packs (rebinding all `3` material primitives per hand), expose a 3-way **`Gloves`** selector (`14oz Boxing (skinned)` / `Open-finger MMA (skinned)` / `Bare hands`) synced with **`Show TRC gloves`**, and automatically switch spread/pointing quick presets to `Open-finger MMA (skinned)` when gloves are enabled.

### Exported experimental assets

- **Runtime rigged GLB** (`14,217,920` B): `public/assets/boxing/lab/boxer-rigged-fingers-runtime.glb`
  - 57 skin joints (24 body + 30 finger + 3 facial deform joints), **3 skinned meshes** (`char1` `171,616` verts, `char1_eyes` `1,476` verts, `char1_mouth` `1,272` verts), unit `[1, 1, 1]` scale, `1.800 m` height.
  - **17 exported animation clips** (`171` channels each, `badTargets: 0`, all finite):
    - 10 hand poses (`0.2917 s`): `pose_open_hand`, `pose_relaxed_natural`,
      `pose_partial_curl`, `pose_closed_fist`, `pose_thumb_opposition`,
      `pose_thumb_touch_index`, `pose_index_extended`,
      `pose_indep_middle_ring_pinky_curls`, `pose_wide_spread`,
      `pose_boxing_guard_closed_fists`.
    - 5 facial clips: `face_neutral` (`0.2917 s`), `face_jaw_open` (`0.2917 s`,
      `0.24 rad`), `face_jaw_clench` (`0.2917 s`, `-0.025 rad`),
      `face_eyes_left_right` (`0.7917 s`, `±0.32 rad`), `face_eyes_up_down`
      (`0.7917 s`, `±0.22 rad`).
    - 2 preserved body locomotion clips: `run` (`0.625 s`, `1.6955 m` at f8),
      `walk` (`1.0 s`, `1.7512 m` at f8).
- **Finger-skinned 14oz boxing glove pair** (`183,688` B): `public/assets/boxing/lab/gloves_fitted_alt.glb`
  - 57-joint Armature + `glove_left_skinned` + `glove_right_skinned` (`1,186`
    vertices each, `15` weighted joints, `673` / `672` curl-moved vertices).
- **Finger-skinned 4oz open-finger MMA glove pair** (`306,092` B): `public/assets/boxing/lab/gloves_mma_alt.glb`
  - 57-joint Armature + `mma_glove_left_skinned` + `mma_glove_right_skinned`
    (`2,454` vertices each, `6` weighted joints, `3.08 / 3.17 cm` independent
    index-stall travel, `0.0 m` pinky-stall neighbor leak).
- **Editable workspace**: `artifacts/boxer-finger-weight-paint-complete.blend`
  (built idempotently from `artifacts/boxer-finger-weight-paint-v6-backup.blend`;
  includes `TRC FACE ANATOMY`, `TRC SKINNED GLOVES`, `TRC MMA GLOVES`, and all
  17 actions).

### Validation results

- `validate_runtime_boxer_deliverable.py`: `passed_v8_deliverable_verified`
  (**`16/16`** checks: 57 joints, 30 finger joints, 3 facial joints,
  `char1_eyes` + `char1_mouth` present, wide jaw `2.62 cm` / eye `3.96 mm`
  displacement, unit scale, `1.800 m` height, 10 hand poses, 5 facial clips,
  2 body clips, `0` dangling tracks, `0` NaN, `0.0 m` L/R isolation leak,
  `0.0 m` facial body leak, valid finger-skinned 14oz boxing gloves, and valid
  finger-skinned open-finger 4oz MMA gloves with `0.0 m` digit-stall neighbor
  leak).
- `validate_manual_finger_weights.py --verify-glb boxer-rigged-fingers-runtime.glb`:
  `passed_reimport_verified` (**`11/11`** checks, `exportedMeshCount: 3`,
  `0 / 1,618` UV seam diffs, `0.0 m` neighbor leaks across all 10 digits).
- `scripts/assets/verify-boxer-ab-browser.mjs` (headless Chromium SwiftShader):
  desktop side-by-side, hands close-up, face shout close-up, face wide-gaze
  close-up, open-finger MMA spread close-up, and mobile 390×844 stacked checks
  all passed (`0` console/page errors, `3` leather/cuff/trim primitives bound
  per boxing glove and `3` per MMA glove, `char1_eyes` + `char1_mouth`
  verified, `21/21` retargets, `10/10` hand poses, `5/5` facial clips, L/R
  isolation, 5-step combat sequence, cross-fades).
- Vitest: `2/2` files, `9/9` tests (`BoxerRetargetProfile.test.ts`,
  `FighterRigBuilder.test.ts`).
- TypeScript: `npx tsc --noEmit -p tsconfig.build.json` exit `0`.
- Python syntax & CI workflow YAML check: `py_compile` + `yaml.safe_load` exit `0`.

Compact reports and rendered/browser screenshots are committed under
`docs/engineering/reports/boxer-fingers/` (including
`v7-face-anatomy-and-gloves-report.json`, `runtime-boxer-deliverable-report.json`,
`runtime-boxer-v8-reimport-check.json`, `v7_face_*.png`, `v7_glove_*.png`,
`v7_guard_shout_front.png`, `v8_mma_*.png`, and `trc-boxing-character-ab*.png`).

### Remaining honest notes

- Real 14oz padded boxing gloves physically enclose all four fingers in a
  single foam chamber (`0.42` dome / `0.50` thumb flexion); switch the lab's
  **`Gloves`** selector to **`Open-finger MMA (skinned)`** or **`Bare hands`**
  when inspecting wide individual-finger separation (`pose_wide_spread`,
  `pose_index_extended`).
- PR #407 remains **open in draft** pending human visual review; Ara3D remains
  the sole live production male boxer.

## How to evaluate

1. Open `/games/boxing/character-lab` on a preview deployment of this branch (Render PR previews are currently disabled for the production service).
2. Compare Ara3D (left) and the 57-joint alternative (right) at matched 1.82 m
   display height, starting in `fighting_idle` with 14oz finger-skinned boxing
   gloves on.
3. Click **`Run guard → L/R punch demo`** and watch both hands maintain closed
   fists through the guard, left jab, right cross/combo, hook, and return to
   guard.
4. Switch camera to **`Head & face`** and test **`Facial expression`** clips
   (`face_jaw_open` wide shout revealing upper & lower teeth + tongue,
   `face_jaw_clench`, `face_eyes_left_right` ±0.32 rad with smoothed almond
   eyelid rims, `face_eyes_up_down` ±0.22 rad).
5. Switch camera to **`Guard & hands`**, **`Left hand`**, or **`Right hand`**,
   and cycle **`Gloves`** across **`14oz Boxing (skinned)`**, **`Open-finger
   MMA (skinned)`**, and **`Bare hands`** while testing independent hand
   presets (`pose_wide_spread`, `pose_index_extended`, `pose_closed_fist`,
   `pose_thumb_opposition`).
6. Check desktop and a real mid-range mobile device before approving any
   production integration.
