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

## How to evaluate

1. Open `/games/boxing/character-lab` on a preview deployment of this branch (Render PR previews are currently disabled for the production service).
2. Compare the two fighters at matched displayed height and same lighting.
3. Replay each available clip and watch shoulder, spine, hip, arm and leg
   deformation on both models.
4. Record any clip where retargeting fails or the alternative visibly deforms.
5. Test on desktop and a mid-range mobile device before choosing a production
   direction.
