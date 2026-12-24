# Homepage featured promotion media

The homepage promotes TRC Boxing Championship, JAPA, TRC Danfo, WHOT Arena, Lagos Property Tycoon and Checkers / Draughts, with separate promotional panels for TRC Ajo / Isusu and TRC Coin Raffle draws.

## Asset-based animated previews

The Boxing, JAPA and Danfo tiles use lightweight, in-page Three.js scene previews assembled from assets already used by their respective TRC games. These are synthetic promotional sequences, not recordings of a real live match or an actual player's session, and must not be presented as captured gameplay footage.

- **Boxing** uses the game's fighter-rig builder, real fighter base models, attached boxing gloves, core and showcase animation clips, the fight-night ring and stage, instanced spectator models, and the production impact-effects system. Its three scenes show a face-off, a combination exchange, and a power-shot / victory beat.
- **JAPA** uses tracked JAPA character rigs, building, streetlight, palm and taxi models, plus the game's character actions.
- **TRC Danfo** uses tracked local character rigs, the actual Lagos Danfo bus model and the game's character actions.

The animated previews pause when scrolled out of view, use a reduced-motion static scene when requested, clean up partially initialized rigs/renderers if a card unmounts during asset loading, and leave the game's artwork plate as the fallback if WebGL or an asset fails. The Boxing preview uses the smaller tracked male base model as an LOD for the homepage card; the full-quality fighter model remains in the game.

## Ajo, raffle and winner-promotion panels

The Ajo advert illustrates circle setup, contribution tracking and rotation planning. It reflects the existing Ajo product flow and displays Preview Mode when live financial execution is disabled. Members should review the actual room terms, schedules and safeguards before joining.

The raffle advert uses the existing TRC celebration sticker artwork and illustrative draw visuals to explain draw discovery, published draw commitments and winner celebrations. The artwork is promotional only; it does not claim that a specific member won or that any particular prize was paid. Raffle participation remains 18+, and entry does not guarantee a prize. The separate free-giveaway product remains distinct from paid TRC Coin raffles.

## Recorded clip delivery

The featured rail can also play a supplied silent looping MP4/WebM when an approved clip is added to TRC_GAMES_CATALOG.previewVideoSrc. An approved recorded clip takes precedence over the animated preview.

Preferred clip profile:
- 6–12 seconds, 16:9 landscape, 720p or lower.
- H.264 MP4 or WebM, muted/no audio, ideally 2–5 MB per clip.
- Capture directly from the real TRC game build.
- Avoid account identifiers, private chat, wallet balances, personal data or wager transactions in the recording.

The expected public clip paths are:
- public/videos/games/boxing-preview.mp4
- public/videos/games/japa-preview.mp4
- public/videos/games/danfo-preview.mp4

The artwork plate remains underneath as poster/fallback, and the whole tile links to the canonical game route so existing sign-in, age and device gates continue to apply.