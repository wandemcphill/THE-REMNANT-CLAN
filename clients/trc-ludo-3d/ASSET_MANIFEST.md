# TRC Ludo 3D - Asset Manifest

Every asset shipped in `public/games/trc-ludo-3d` (the Godot web export) is listed here with size, a SHA-256 prefix for tamper detection, origin and licence. Licence analysis lives in `docs/engineering/LUDO_ASSET_LICENSES.md`.

## 3D content

| Item | Origin | Licence |
| --- | --- | --- |
| Board, tiles, bases, home lanes, safe-square stars | Procedural geometry built at runtime in `scripts/game/ludo_board_3d.gd` | Original TRC code |
| Pawns (multi-tier), dice with recessed pips | Procedural geometry in `ludo_token_3d.gd`, `ludo_dice_3d.gd` | Original TRC code |
| Theme palettes (free starters and paid) | Data in `scripts/data/ludo_themes.gd` (colours and material parameters only) | Original TRC code |

No third-party GLB / glTF models are shipped. Geometry is generated in code, so there is no model licence exposure and the download stays small. Nothing prevents swapping in licensed GLBs later: add the file here and in the licence doc first, then load it through the same node factories.

## Audio, images, fonts

| File | Bytes | SHA-256 (16) | Origin / licence | Status |
| --- | --- | --- | --- | --- |
| `assets/audio/bgm_lounge.ogg` | 473524 | 04c4ff64bb5c61db | Prototype README: "original" lounge loop | **Provenance unverified** |
| `assets/audio/dice_roll.wav` | 27386 | 3ef12fab6fd2d846 | Prototype README: original SFX | **Provenance unverified** |
| `assets/audio/token_capture.wav` | 15920 | 2fa2c6be141b8034 | as above | **Provenance unverified** |
| `assets/audio/token_home.wav` | 28708 | 8c16253533ca3905 | as above | **Provenance unverified** |
| `assets/audio/token_hop.wav` | 3792 | 1b21b66afad2679a | as above | **Provenance unverified** |
| `assets/audio/token_release.wav` | 11510 | 26b45f8949854bd4 | as above | **Provenance unverified** |
| `assets/audio/turn_skip.wav` | 9746 | bbb9096463a717fb | as above | **Provenance unverified** |
| `assets/audio/ui_click.wav` | 2028 | 5ae54a9578ac72aa | as above | **Provenance unverified** |
| `assets/audio/victory.wav` | 55168 | 87b5590d9d0d0370 | as above | **Provenance unverified** |
| `assets/avatars/avatar_1.png` | 52242 | b402a7f136d716dc | Prototype README: "custom" portrait | **Provenance unverified** |
| `assets/avatars/avatar_2.png` | 45517 | 9f1acd10f4e743be | as above | **Provenance unverified** |
| `assets/fonts/NotoSans-Bold.ttf` | 203012 | c6e5c368da9713fe | Noto Sans, Google | SIL OFL 1.1 (`assets/fonts/OFL.txt`) |
| `assets/fonts/NotoSansSymbols2-Regular.ttf` | 583072 | c897d3cb5ebfb09d | Noto Sans Symbols 2, Google | SIL OFL 1.1 |
| `assets/fonts/NotoEmoji-Regular.ttf` | 878928 | 65fc21f6ad86acbe | Noto Emoji, Google | SIL OFL 1.1 |
| `assets/fonts/VarelaRound-Regular.ttf` | 132748 | e1e47eb66dbc2ddc | Varela Round, Joe Prince | SIL OFL 1.1 |
| `assets/fonts/default_font.tres` | 422 | 6fd6ed30588a2360 | Godot resource referencing the fonts above | Original TRC |

## Runtime and tooling

| Component | Licence |
| --- | --- |
| Godot Engine 4.3 web export template | MIT |
| Next.js / React (host page) | MIT |

## Procedure for adding or replacing an asset

1. Record the file, source URL, author and licence in this table and in `docs/engineering/LUDO_ASSET_LICENSES.md`.
2. Only CC0, CC-BY (with credits), MIT or OFL assets. No "free for personal use", no NC, no ND, no ripped game assets.
3. Keep audio under 100 KB per SFX and under 500 KB for the loop; re-export with `scripts/ludo/export-godot-web.mjs`.
4. Re-run `node scripts/ludo/export-godot-web.mjs` and commit the regenerated build.
