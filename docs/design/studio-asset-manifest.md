# Studio asset manifest

Five studio zips were reviewed and wired into TRC. Everything below is **presentation only**: scoring,
buzzer fairness, raffle draws, wallets, coins and Paystack are untouched and stay server-authoritative.

Re-import assets (idempotent): `node scripts/studio/import-studio-assets.mjs "<folder with extracted zips: live, show, wheel, stickers, quiz2>"`.
Generated stylesheets: `scripts/studio/scope-quiz-show-css.mjs`, `scripts/studio/scope-wheel-css.mjs`.

| Zip | Verdict | Where it lives in TRC |
| --- | --- | --- |
| `remnant-clan-live` | Wired | `src/lib/gift-stage/**`, `src/components/gifts/GiftStageOverlayHost.tsx`, `public/gift-stage/**` |
| `studio-raffle / remnant-clan-studio` (Godot sticker studio) | Wired | `src/lib/stickers/studio-*`, `src/components/stickers/StickerArt.tsx`, `public/stickers/studio/**` |
| `trc-arena-quiz-show` (Eko Prime Arena) | **Chosen quiz show, wired** | `src/games/trc-arena-quiz-show/**`, `src/lib/games/quiz-show-studio-adapter.ts`, `src/components/games/QuizShowStudioHost.tsx`, `public/quiz-show/**` |
| `clan-broadcast-wheel` | Wired | `src/lib/broadcast-wheel/**`, `src/components/broadcast-wheel/**`, `public/broadcast-wheel/**` |
| `trc-quiz-arena` (Downloads, Phaser) | **Not wired** | see below |

## Why Eko Prime Arena and not `trc-quiz-arena`

* The TRC quiz show already has a 5-contestant elimination / steal-buzzer engine
  (`src/lib/games/game-show.ts`) with viewer projections. Eko Prime Arena is shaped for exactly that:
  4-5 podiums, A/B/C/D, steal buzzer, official reveal, and a **separate spectator contract that carries no
  question text until reveal**.
* `trc-quiz-arena` is a Phaser single-screen prototype with no separation between player and spectator
  data and no buzzer/elimination model. Adopting it would mean re-implementing the engine contract and adding
  a second game runtime (Phaser) to the bundle for no product gain.

## Gift animations (`remnant-clan-live`)

* One `GiftStageOverlayHost` is mounted by `LiveArenaSpectatorShell`; it listens to the in-page gift bus and to
  Realtime `match_gift` on `arena:<matchId>:public`. Server broadcasts come from the existing gift routes.
* Chase and Quiz Show studio gift rails delegate to the same overlay (no duplicate queue).
* Tier 1-4 durations 1.8 / 2.6 / 3.8 / 4.8 s, FIFO queue (max 10), combo counter, low-data and reduced-motion aware.
* Gift PNGs are converted to WebP (512 px). Ambience loop from the zip is **not** shipped (no autoplay audio).
* **Tier-4 apex gifts** (panda, dolphin, komodo-dragon, polar-bear, black-jaguar): added as the draft migration
  `supabase/migrations/20261330_trc_tier4_apex_gifts.sql`. **Not applied to live Supabase.** Prices
  5,000 / 7,500 / 10,000 / 12,500 / 15,000 TRC are **placeholders** for the owner to set.

## Stickers (Godot sticker studio)

* 20 studio stickers in 3 packs (`trc-studio-hype-praise`, `trc-studio-banter-shock`, `trc-studio-football-gaming`),
  slugs prefixed `studio-` so they never collide with the existing 2D catalogue.
* Static 512 px WebP plus an animated WebP. `StickerArt` plays the animation on hover (grids) or automatically
  (single stickers, reaction feed) and always falls back to static in low-data, reduced-motion and Save-Data.
* Migration `supabase/migrations/20261331_trc_studio_sticker_packs.sql` (adds `animated_asset_url`, seeds packs and
  stickers) is a **draft, not applied**. Pack price 350 TRC is a **placeholder**. Stickers whose cultural
  verification is `pending_native_review` are seeded as `in_review` (hidden until a native reviewer approves).
* `selectApprovedStickers` falls back to the old column list when the new column is absent (error 42703), so the
  app keeps working before the migration is applied.

## Quiz show (Eko Prime Arena)

* Contract split is preserved. `QuizContestantStage` receives `ContestantStageData` only for an active contestant;
  everyone else (spectators, eliminated players, host view) gets `QuizSpectatorStage` with `SpectatorSafeData`.
* Zero-leak rule is enforced in `quiz-show-studio-adapter.ts` and covered by tests: before `round_reveal` the
  spectator payload contains no prompt, options, answer key or explanation, **even if the input is a host
  projection that already has them**.
* User-controlled contestant names are HTML-escaped where the studio code used `innerHTML`.
* Simulated studio panels with no TRC data source are hidden (not faked): audience-poll lifeline, simulated gift
  panel/3D gift adapter, studio reaction counters, fictional sponsor ticker (stubbed), comment/presence column.
  Real gifts and reactions use the shared TRC rails.
* Controls: the studio stage dispatches `press_buzzer`, `submit_turn_answer`, `submit_buzz_answer` through the
  existing `/api/arena/matches/:id/actions` handler. The legacy contestant-actions panel is hidden only while the
  studio stage is interactive; the old `QuizGameShowStage` remains the fallback for non-4-option shows.
* Audio: SFX only; the studio theme loop is opt-in (`SoundEngine.enableBgm`) and off by default.
* three.js backdrop is dynamically imported and skipped in low-data mode.

## Broadcast wheel

* `spinToSliceIndex(0..23)` is the only entry point; invalid indices reject with `RangeError`, never a random slice.
* Raffle: `RaffleCeremonyModal` spins to the settled rank-1 winner using
  `derivePresentationWinnerIndex("<drawId>:<userId>:<rank>", 24)` (`src/lib/finance/raffle-wheel-presentation.ts`),
  labelled **OFFICIAL SERVER WINNER**. The v1 DTO uses 12 slots; the 24-slice index modulo 12 equals the DTO index
  (tested). Without canvas, or with reduced motion, the previous drum reel is used. The owner-only draw route is untouched.
* Live Stage: `BroadcastWheelWarmup` runs in **WARM-UP ENTERTAINMENT SPIN** mode on real entrants only, with a
  "not a prize draw" card. Prize journeys still settle via the server draw.
* The zip's fictional mock/warm-up roster (Elena Vance etc.) was removed.

## Licences

Bundled in the repo next to the assets: `public/gift-stage/LICENSES.txt`, `public/quiz-show/LICENSES.txt`,
`public/broadcast-wheel/LICENSES.txt`, `public/stickers/studio/LICENSES.txt`, plus OFL.txt for Chakra Petch /
Space Mono. Library licences listed in the zips: three.js (MIT), Phaser (MIT), Rapier (Apache-2.0), Godot (MIT).
Of those, only three.js is used at runtime (already a project dependency).

## Open items (owner)

1. ~~Apply `20261330` and `20261331`~~ **Applied to live Supabase 2026-12-16** (prices confirmed by the owner: gifts 5,000-15,000 TRC, packs 350 TRC). Applied via direct SQL, so `supabase_migrations.schema_migrations` was not updated; record them there if you use `supabase db push`.
2. Native review of `pending_native_review` stickers before they go live.
3. Live multi-account Realtime pass (two accounts gifting, Quiz Show with 3+ contestants) on the deployed host.

## Verification (2026-12-16)

* `tsc --noEmit`: 0 errors in studio files; 22 pre-existing errors in the unrelated penalty-clash / ludo work in progress.
* `npx vitest run`: 1203 tests pass. Not failing because of this work: 3 node:test files (chase/danfo, run by `node --test`), and 2 tests that time out only under full-suite load and pass alone.
* `npm run build` fails on the already-committed `/japa` page (`ara3d` worker URL in Turbopack), not on any studio file.
* Browser (dev server): `/stickers` (1280 and 390), `/live/stage` warm-up wheel (1280 and 390), `/raffle` (390) render with no overflow and no broken images. Two layout bugs found and fixed there: the wheel needed `bw-fill` inside aspect-ratio frames, and the compact HUD overflowed at 390.
* Not verifiable here: `/admin/arena-preview` (needs an admin session), the raffle ceremony wheel and the quiz show studio on a real match (need an owner draw / live multi-account match), and wheel spin completion in the embedded browser (about 1 fps there; landing is covered by `rotation-physics.test.ts`).
* Local browsers may keep a stale service worker (`trc-pwa-v4`) that serves old dev bundles; unregister it when checking dev changes.
