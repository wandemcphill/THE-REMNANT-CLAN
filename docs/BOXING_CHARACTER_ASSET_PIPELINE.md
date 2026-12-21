# TRC Boxing Character and Mixamo Asset Pipeline

## Male model

The male fighter is generated from the exact Ara 3D Gen recipe at
`src/games/trc-boxing/characters/ara-mma-fighter.params.json`.

`predev`, `pretest` and `prebuild` run
`scripts/assets/prepare-boxing-assets.mjs`, which generates the 69-bone Ara
T-pose model at:

`public/assets/boxing/characters/boxer_male_ara.glb`

The female boxer base is unchanged. The male runtime uses the exported source
height (219 cm) to scale the model to each fighter's configured height. The
original high-detail skin texture is retained and TRC's separate boxing gloves
are attached to the hand bones.

## Import the 97 Mixamo boxing clips

The raw Mixamo FBXs are rights-restricted source files. Keep them out of the
public repository. On the asset-maintainer machine, put the supplied archive at:

`scripts/assets/source/boxing/BOXING SKILLS.zip`

Then run:

```bash
npm run boxing:mixamo-import
```

This command:

1. Rebuilds the clean Ara base model (without its unrelated default animations).
2. Extracts the 97 FBX files into a temporary directory.
3. Runs the installed, version-locked Ara 3D Gen retargeter against the Ara male
   character.
4. Saves one combined GLB containing the boxer mesh and all imported motions.
5. Checks that the mapped jab, cross combination, hooks, uppercut, body hooks,
   guard, evasions, pivots, hit reactions, knockdown, get-up and recovery clips
   exist and contain animation channels on the expected rig bones.
6. Replaces `boxer_male_ara.glb` only after validation succeeds.

The raw FBXs and intermediate Ara pack are not copied into `public/` or Git.
The final compiled character+animation GLB is the only game asset. Commit that
generated GLB to the feature branch so clean CI and production deploys can use
it without needing the private source ZIP.

The source ZIP path is git-ignored. Do not remove that ignore rule.

## Runtime binding

`FighterRigBuilder` and `BoxingClipLibrary` share a GLTF cache. The game
loads the generated male model once; `AnimationClip` objects are read from
that same GLB and bound by the Mixamo-compatible Ara bone names. The catalogue
prefers the Mixamo clip IDs when present and retains the existing TRC clips as
fallbacks until the compiled GLB includes the complete required set.

For a fresh checkout with no private ZIP and no compiled retargeted model, CI
builds the static Ara model and runs the existing animation pack. It does not
claim that the Mixamo clips were imported. The import command must be run with
the private source ZIP available before the new motions become active in
production.
