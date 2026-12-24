# Homepage featured promotion media

The homepage promotes TRC Boxing Championship, JAPA, TRC Danfo, WHOT Arena, Lagos Property Tycoon and Checkers / Draughts, with separate promotional panels for TRC Ajo / Isusu and TRC Coin Raffle draws.

## Instant game-specific poster covers

The homepage game rail uses static, game-specific poster artwork so visitors see the promotion immediately instead of waiting for WebGL assets or video clips to download. Each poster is rendered as a flat visual cover in the card; it is not assigned to a character material, skin, mesh or in-game texture.

- **Boxing** uses a dramatic close-up fight-night composition: red-corner power punch, blue-corner opponent, ring ropes, impact burst and the game's red/blue arena identity.
- **JAPA** keeps its Lagos / London / Atlanta life-simulation identity.
- **TRC Danfo** keeps the yellow Lagos bus and road-career visual.
- **WHOT**, **Lagos Property Tycoon** and **Checkers / Draughts** each retain their own card, board, property and strategy artwork.

The covers are simple SVG / CSS artwork and render in the initial page response. The homepage does not mount a Three.js renderer, fetch a character rig, or autoplay a promotional clip for any featured card. Full game assets and interactive scenes remain on their respective game pages and load only after a visitor opens a game.

## Ajo, raffle and winner-promotion panels

The Ajo advert illustrates circle setup, contribution tracking and rotation planning. It reflects the existing Ajo product flow and displays Preview Mode when live financial execution is disabled. Members should review the actual room terms, schedules and safeguards before joining.

The raffle advert uses the existing TRC celebration sticker artwork and illustrative draw visuals to explain draw discovery, published draw commitments and winner celebrations. The artwork is promotional only; it does not claim that a specific member won or that any particular prize was paid. Raffle participation remains 18+, and entry does not guarantee a prize. The separate free-giveaway product remains distinct from paid TRC Coin raffles.

## Featured media loading

The homepage rail intentionally does not load `previewVideoSrc` footage or WebGL story scenes. Existing recorded clips can be presented on a dedicated, user-initiated game details page, but they must not delay the first homepage view. Keep the flat poster visible as the stable cover and preserve the canonical game link so sign-in, age and device gates continue to apply.

## Game and quiz discovery cards

The Games Hub now gives every one of the nine game entries a full synopsis plus three plain-language action highlights, so visitors can see what they will do before opening a game. The homepage's featured game rail also shows a synopsis and two quick activity highlights on each of its six featured game cards.

The reusable `AnimatedStickerCover` frame adds slow floating artwork, a soft moving sheen and twinkling accents. It wraps the bespoke `GameArtworkPlate` illustrations in the Games Hub and featured rail. The homepage rail uses only the static game-specific poster artwork; it no longer mounts WebGL story previews or hidden media players. The full 3D game assets load on the game's own route. All sticker-cover motion stops for `prefers-reduced-motion`.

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
