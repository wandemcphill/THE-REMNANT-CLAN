# Homepage featured promotion media

The homepage promotes TRC Boxing Championship, JAPA, TRC Danfo, WHOT Arena, Lagos Property Tycoon and Checkers / Draughts, with separate promotional panels for TRC Ajo / Isusu and TRC Coin Raffle draws.

## Asset-based animated previews

The Boxing, JAPA and Danfo tiles use lightweight, in-page Three.js scene previews assembled from assets already used by their respective TRC games. These are synthetic promotional sequences, not recordings of a real live match or an actual player's session, and must not be presented as captured gameplay footage.

- **Boxing** uses the game's fighter-rig builder, real fighter base models, attached boxing gloves, core and showcase animation clips, the fight-night ring and stage, instanced spectator models, and the production impact-effects system. Its three scenes show a face-off, a combination exchange, and a power-shot / victory beat.
- **JAPA** uses tracked JAPA character rigs, building, streetlight, palm and taxi models, plus the game's character actions. Three synced dialogue scenes show two characters discussing plans, exploring the city, and starting a new chapter.
- **TRC Danfo** uses tracked local character rigs, the actual Lagos Danfo bus model and the game's character actions. Three dialogue scenes follow a conductor calling passengers, handling fares, and announcing a stop.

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

## Game and quiz discovery cards

The Games Hub now gives every one of the nine game entries a full synopsis plus three plain-language action highlights, so visitors can see what they will do before opening a game. The homepage's featured game rail also shows a synopsis and two quick activity highlights on each of its six featured game cards.

The reusable `AnimatedStickerCover` frame adds slow floating artwork, a soft moving sheen and twinkling accents. It wraps the bespoke `GameArtworkPlate` illustrations in the Games Hub and featured rail. The Boxing, JAPA and Danfo story previews still render above that poster art where available; the artwork remains the fallback. All sticker-cover motion stops for `prefers-reduced-motion`.

The Quiz Hub and homepage each show all six quiz experiences with distinct sticker-style covers, a practical synopsis and action highlights. The six covers use their relevant TRC studio / arena imagery where available and bespoke quiz-format artwork for the remaining experiences. Drop Zone uses its quiz / coin-pusher identity, not an unrelated football image.

The 18-field Solo Practice Studio also gives every subject its own illustrated cover and three examples of what learners can practise. These are CSS-animated illustrated covers, not prerecorded footage. All motion respects the reduced-motion preference.

## Connections homepage story

The homepage has a standalone TRC Connections feature section, outside the collapsed specialist directory. It is intentionally positioned as broader than dating and links to the existing `/connections` product rather than creating a second implementation.

The six-scene animated story preview cycles through:
1. Friends, shared interests and community.
2. Member-hosted activities, local events and travel-buddy requests (illustrative examples only; no live member data is fabricated).
3. Private, consent-based introductions where both people must accept.
4. Love discovery with user-controlled visibility and text-only chat after a mutual match.
5. Private Nikah profiles with optional Wali involvement and limited, revocable access.
6. Private Blueprint criteria, dealbreakers, fit threshold and watch alerts.

The section and preview label Connections as 18+. Public-preview privacy is described accurately: only listings opted into public discovery appear, private profiles stay private, and exact event venues are shared only after approval. The animation pauses while outside the viewport, respects `prefers-reduced-motion`, and retains readable text outside the decorative scene artwork.
