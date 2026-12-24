# Homepage featured game showcase media

The homepage game rail features TRC Boxing Championship, JAPA, TRC Danfo, WHOT Arena, Lagos Property Tycoon and Checkers / Draughts.

## Current fallback

Each tile currently uses the game's own TRC artwork plate. These are illustrations, not gameplay captures. No Boxing, JAPA or Danfo gameplay video files are present in the repository yet, so the homepage must not label those fallback illustrations as videos or imply that real gameplay footage is already available.

## Clip delivery

The first video targets are:

- `public/videos/games/boxing-preview.mp4`
- `public/videos/games/japa-preview.mp4`
- `public/videos/games/danfo-preview.mp4`

WHOT Arena, Lagos Property Tycoon and Checkers can use the same format when clips are ready.

Preferred clip profile:

- 6–12 seconds, 16:9 landscape, 720p or lower.
- H.264 MP4 or WebM, muted/no audio, ideally 2–5 MB per clip.
- Capture directly from the real TRC game build. Do not use stock footage or reconstructed scenes as a substitute for gameplay.
- Avoid account identifiers, private chat, wallet balances, personal data or wager transactions in the recording.

When a clip is committed, set that game's `previewVideoSrc` field in `TRC_GAMES_CATALOG` to its public path. The featured rail then plays the silent loop only while the tile is visible and motion is allowed. The artwork plate remains underneath as its poster/fallback. The whole tile links to the canonical game route, so the existing sign-in, age and device gates continue to apply.
