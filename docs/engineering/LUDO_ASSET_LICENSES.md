# Ludo 3D - Asset Licences and Provenance Audit

Companion to `clients/trc-ludo-3d/ASSET_MANIFEST.md`.

## Summary

| Class | Status |
| --- | --- |
| 3D models | None shipped. Board, pawns and dice are generated in code. No third-party licence needed. |
| Fonts (4 files) | SIL Open Font License 1.1. Licence text is bundled at `clients/trc-ludo-3d/assets/fonts/OFL.txt`. Redistribution and embedding in a web build are permitted; the fonts must not be sold on their own. |
| Engine | Godot 4.3, MIT. Copyright notice is reproduced in Godot's bundled licence output. |
| Audio (9 files) | **Provenance unverified.** The prototype's README states they are original; no source, author or licence file came with the ZIP. |
| Avatars (2 PNG) | **Provenance unverified.** The README says "custom"; no source recorded. |

## What was checked

- The ZIP's only licence file (`LICENSES.txt`) covers Phaser, Three.js, Rapier and Godot. It is generic and does not mention any audio or image asset.
- The prototype was supplied as a generated bundle, so "original" cannot be confirmed from the artefact alone. File hashes are recorded in the manifest so any later claim can be checked against exactly what shipped.

## Decision and action required before real-money launch

1. Ludo ships behind `TRC_LUDO_ENABLED=0` and `TRC_LUDO_REAL_VALUE=0`. While paid features are off, audio and avatar provenance is a content-risk item, not a payment-risk item.
2. **Before enabling the feature publicly**, do one of:
   - Obtain written confirmation (author or generation tool terms) that the audio and avatars are TRC-owned or commercially usable and add it to this file; or
   - Replace them with CC0 equivalents (for example Kenney "Casino Audio" / "Interface Sounds", or Freesound CC0 clips) and update the manifest.
3. The audio manager guards every load with `ResourceLoader.exists` and honours the mute setting (`LudoClientSettings.muted`), so the game plays without any audio file and replacing files cannot break the build.
4. The two avatars are only decorative seat portraits (`GameState.get_avatar_texture`). Replacing them means overwriting the two PNGs with the same names; no gameplay logic depends on them.

## Credits required by licence

None of the shipped assets require attribution beyond including the OFL text, which is already in the build's asset directory.
