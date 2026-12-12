# TRC Reuse & Permission Register

**Branch:** `feat/trc-social-gaming-expansion` *(originally audited on `trc-gemini-handover-2026-12-10`)*  
**Audit Date:** 2026-12-10 · **Social Expansion Update:** 2026-12-12  
**Evaluation Scratch Directory (Outside TRC Repo):** `C:\Users\ayomc\.gemini\antigravity\brain\f4b297d8-f7b9-472b-898f-b77046d75250\scratch\eval-repos\`

> **Important Note on Integrity:** Every commit SHA, license string, file path, and dependency listed below was directly inspected from GitHub / cloned source trees during this session. No repository was cloned inside `c:\Users\ayomc\Desktop\TRC`.

---

## 1. Status of the Six Owner-Approved Projects (RESOLVED)

The mission directive stated that the user had obtained owner permission for **six previously discussed projects** and instructed Gemini not to guess if records were missing. Following our initial handover flagging slots 2–6 as unrecorded in the repository, **the user explicitly confirmed (2026-12-10) owner approval covering ALL evaluated candidate repositories listed below** (extending beyond the initial 6 to all 12 candidates inspected).

**Legal & Technical Separation Preserved (Non-Negotiable):**
- Owner permission clears upstream source adaptation across the 12 inspected repositories (including `CarlosSardo/padishooter89` and `jayesheuro/snakes-and-ladders`, which lacked a root `LICENSE` file).
- **Third-party IP & proprietary carve-outs still apply automatically and are EXCLUDED:**
  - `CarlosSardo/padishooter89`: Strip real European football clubs/leagues in `js/teams.js` (`Real Madrid`, `FC Barcelona`, `Champions League`, etc.) and replace Google Fonts CDN with local TRC styling.
  - `raishack/smash-tournaments`: Do NOT import Nintendo / Sega / Rivals of Aether character stock icons listed in `THIRD_PARTY_NOTICES.md`.
  - `Lawndlwd/quizz`: Do NOT redistribute `server/assets/opentdb.json` verbatim without honoring Open Trivia DB `CC BY-SA 4.0` attribution/share-alike (or curate TRC-authored / Naija Quiz questions instead).
  - `novuhq/novu` & `BerriAI/litellm`: Do NOT import proprietary Enterprise directories (`EE-PACKAGES-LICENSE`, `litellm/enterprise/LICENSE`).
- **Architectural Recommendation Unchanged:** Permission to reuse a repository does NOT mean importing incompatible runtimes (Python proxies, NestJS+Keycloak, Go video streamers, Mongo/Redis/Socket.IO monoliths). Adopt our **ADAPT / SELECTIVE REUSE** matrix in Section 2 below.

### Owner-Confirmed Permission Register
| Group / Slot | Repository URL | Owner | Confirmed by User? | Verified Commit SHA | Approved Integration Scope |
|---|---|---|---|---|---|
| **Core Game UI (1 / 6+)** | `https://github.com/CarlosSardo/padishooter89` | `CarlosSardo` (Carlos & Diogo Sardo) | **YES (Mission §6.D + User 2026-12-10)** | `a059b048843311b758cff2e732ec64b9f4b53e20` | **ADAPT**: 800x600 perspective pitch & 9-zone goal geometry, dive vectors, audio cues; replace rules with TRC server engine; strip European clubs & external font CDN |
| **Confirmed Batch (2 / 6+)** | `https://github.com/Hassan01-dev/league-circuit` | `Hassan01-dev` | **YES (User 2026-12-10)** | `e67570998e3edc5036367e3f47457f4fe6c801a1` | **ADAPT**: Pure TypeScript single/double elim, round-robin, Swiss pairings & Buchholz standings (`src/lib/tournaments/brackets.ts`), bracket UI patterns |
| **Confirmed Batch (3 / 6+)** | `https://github.com/Lawndlwd/quizz` | `Lawndlwd` | **YES (User 2026-12-10)** | `c3e013ece450e07d6e69e0fca217432fdf2fa20c` | **SELECTIVE REUSE**: Scoring normalization helpers (`questionScoring.ts`), TimerBar/Podium/QuestionReveal React patterns; reject SQLite/Express/Socket.IO & avoid `opentdb.json` CC BY-SA mix-in |
| **Confirmed Batch (4 / 6+)** | `https://github.com/OpenQuester/OpenQuester` | `OpenQuester` | **YES (User 2026-12-10)** | `8feac1ce50c46f9b4cc0c099358b4bbad82cf079` | **ADAPT SPECS**: Game-show buzzer fairness & false-start state machine (`src/lib/games/game-show.ts`); reject TypeORM/Redis/Discord server stack |
| **Confirmed Batch (5 / 6+)** | `https://github.com/jayesheuro/snakes-and-ladders` | `jayesheuro` | **YES (User 2026-12-10)** | `eca3f8071daf3586b688c49d5e1f26ce6c2596d0` | **REFERENCE SVG BOARD**: 10x10 SVG board square coordinates/Bezier snake layout patterns paired with TRC's deterministic `src/lib/games/dice-race.ts`; reject Socket.IO/`db.json` server |
| **Confirmed Batch (6 / 6+)** | `https://github.com/quizdock/quizdock` | `quizdock` | **YES (User 2026-12-10)** | `72ee31f75108c78fcd09fa63ce405588a8412578` | **UX REFERENCE ONLY**: Quiz authoring & lobby UX ideas; reject NestJS + Prisma + Redis + Keycloak/Authentik monolith |
| **Additional Confirmed (7–12)** | `raishack/smash-tournaments`, `boardgameio/boardgame.io`, `phaserjs/phaser`, `owncast/owncast`, `novuhq/novu`, `BerriAI/litellm` | Upstream Owners | **YES (User confirmed all candidates 2026-12-10)** | Listed in §2 below | **ARCHIVED / REJECTED FOR V1**: Cleared on permission, but technically superseded (`league-circuit` > `smash-tournaments`, native SVG/Canvas > `phaser`/`boardgame.io`, TRC Comms V2 > `novu`, no video server `owncast`, server `fetch` AI adapter > `litellm` proxy) |

---

## 2. Complete Technical & Legal Evaluation of All 12 Candidate Repositories

### Summary Matrix
| # | Candidate | Exact SHA (Inspected 2026-12-10) | License | Maintained? | Decision for TRC |
|---|---|---|---|---|---|
| 1 | `CarlosSardo/padishooter89` (`main`) | `a059b048843311b758cff2e732ec64b9f4b53e20` | MIT | Active (2026-06-27) | **ADAPT (Spike Proven)** — Penalty Clash 2D stage/renderer & audio; replace game resolution rules with server-authoritative TRC rules |
| 2 | `Hassan01-dev/league-circuit` (`main`) | `e67570998e3edc5036367e3f47457f4fe6c801a1` | MIT | Active (2026-12-06) | **ADAPT (Spike Proven)** — Pure TS bracket/round-robin/Swiss/standings math (`src/lib/formats.ts`, `standings.ts`) + bracket UI pattern |
| 3 | `Lawndlwd/quizz` (`main`) | `c3e013ece450e07d6e69e0fca217432fdf2fa20c` | MIT | Active (2026-11-26) | **REFERENCE / SELECTIVE REUSE** — Scoring helpers (`questionScoring.ts`), `TimerBar`/`QuestionReveal`/`Podium` React UI ideas; **reject** SQLite/Express server & Socket.IO monolith |
| 4 | `OpenQuester/OpenQuester` (`main`) | `8feac1ce50c46f9b4cc0c099358b4bbad82cf079` | MIT | Active (2026-11-16) | **REFERENCE ONLY (Specs Adapted)** — Reused buzzer state machine design (`docs/specs/buzzer-state-machine.md`) for TRC Quiz Game Shows; **reject** Express/TypeORM/Redis/Socket.IO stack |
| 5 | `jayesheuro/snakes-and-ladders` (`master`) | `eca3f8071daf3586b688c49d5e1f26ce6c2596d0` | **NO `LICENSE` file** (`ISC` in `package.json` only) | Small demo (2026-05-05) | **REFERENCE / REBUILD NATIVELY** — Clean 10x10 SVG board math (`Board.jsx`); trivial to build natively in TRC without Socket.IO/JSON-file backend & missing license risk |
| 6 | `quizdock/quizdock` (`main`) | `72ee31f75108c78fcd09fa63ce405588a8412578` | MIT | Active (2026-12-07) | **REFERENCE ONLY** — Heavy NestJS+Prisma+Redis+Keycloak/Authentik monorepo (`@quiz-dock/*`); incompatible with Next.js/Supabase single stack |
| 7 | `raishack/smash-tournaments` (`main`) | `0af9cb25282064c8ecac37bd17c0641fa407c7d2` | MIT (+ third-party game notices) | Active (2026-12-07) | **REJECT (Reference Swiss Only)** — Express + Firebase + start.gg + Smash/Nintendo icons (`THIRD_PARTY_NOTICES.md`); `LeagueCircuit` is vastly cleaner & native Next.js/TS |
| 8 | `boardgameio/boardgame.io` (`main`) | `47adef2b46e375999931209ba7b41e9654c506e1` | MIT | Active (2026-10-26) | **REJECT** — Heavy Koa+Socket.IO+Redux+Immer turn-based server framework; fights Next.js/Supabase Realtime + server-first RPC state |
| 9 | `phaserjs/phaser` (`master`) | `b700fd9639091b0f80945c58b18c430b145f60bc` | MIT | Very Active (2026-12-10) | **DEFER / AVOID FOR V1** — ~1MB+ HTML5 WebGL/Canvas engine overkill for lightweight low-data 2D board, coin-pusher, and 9-zone shooter; native SVG + tiny HTML5 Canvas (`<30 KB`) fits Nigeria low-data far better |
| 10 | `owncast/owncast` (`develop`) | `c0c4689007dfe879712a1f39a335cc84cc0f388a` | MIT | Very Active (2026-12-10) | **REJECT** — Go + RTMP/HLS video streaming server; contradicts TRC's explicit no-video-streaming / low-data + TikTok deep-link requirement |
| 11 | `novuhq/novu` (`next`) | `ebf790c9c4cab186e24dfaf56296a3466b6df4cb` | Dual: MIT (`LICENSE-MIT`) + Proprietary (`EE-PACKAGES-LICENSE`) | Very Active (2026-12-10) | **REJECT FOR V1** — TRC already built a working Postgres V2 Communications Hub (`20261230`–`20261269`) with Termii/AT/Meta/Resend/VAPID & Naira budget circuit-breaker; Novu requires Mongo+Redis+BullMQ or paid SaaS |
| 12 | `BerriAI/litellm` (`main`) | `8ca38a2814932585e8cde7e8ce26c9fbf523a64f` | Dual: MIT + Proprietary `litellm/enterprise/LICENSE` | Very Active (2026-12-10) | **REJECT PROXY SERVER (Optional Future Gateway)** — Python/Rust proxy + Postgres/Redis is unnecessary overhead for TRC's bounded AI; use direct TypeScript `AiProviderAdapter` over server `fetch` first |

---

## 3. Detailed Candidate-by-Candidate Technical Breakdown & Separate Third-Party Asset Inventory

### 3.1 `CarlosSardo/padishooter89` (Owner-Authorised per §6.D)
- **URL & SHA:** `https://github.com/CarlosSardo/padishooter89` @ `a059b048843311b758cff2e732ec64b9f4b53e20` (cloned to scratch & inspected in full)
- **What It Genuinely Provides:** Zero-dependency vanilla HTML5 Canvas (`800x600`) retro 8-bit penalty shootout (`index.html`, `css/style.css`, `js/game.js` 1509 lines, `js/crowd.js` 231 lines, `js/audio.js` 398 lines Web Audio synthesizer, `js/teams.js` 209 lines, `js/leaderboard.js`). Clean 3x3 goal grid (`GOAL = { x: 250, y: 170, w: 300, h: 82 }`), perspective pitch/box/referee/keeper/shooter procedural pixel rendering, animated crowd cheers/confetti, and zero external audio files.
- **Tech / DB / Realtime:** Pure client-side HTML/JS/CSS; `localStorage` leaderboard; zero backend, zero multiplayer networking.
- **Reusable vs. Rebuild Natively:**
  - **Reuse/Adapt:** 800x600 perspective pitch & goal drawing, keeper dive interpolation (`toPadiShooterRendererCue` proven in `src/lib/games/penalty-clash.ts`), Web Audio chiptune synth (`js/audio.js` behind a mute toggle, off in Low-Data mode), animated pixel crowd (`js/crowd.js` disabled in Low-Data mode).
  - **Replace Natively (CRITICAL):** `js/game.js` uses `Math.random()` (`resolveOutcome` has up to 13% random `miss` + adjacent fingertip saves + local screen sharing). **All** rules are replaced by TRC's server-authoritative `src/lib/games/penalty-clash.ts` (quiz speed/accuracy role assignment, both-wrong -> no penalty, strictly on-target 9 zones, center hold = save, move away from center = goal).
- **Separate Third-Party Dependencies, Assets & Trademark Inventory:**
  - Google Font `Press Start 2P` loaded via CDN in `index.html:12-16` (SIL Open Font License — host self-contained or use TRC fonts to avoid external Google Fonts dependency in Low-Data mode).
  - `js/teams.js:70-196` hardcodes real European football clubs & leagues (`Real Madrid`, `FC Barcelona`, `Manchester City`, `Premier League`, `Champions League`, etc.) — **DO NOT ship third-party club/league names/marks inside TRC; replace with TRC Clan identities, Nigerian states, or generic kits!**

### 3.2 `Hassan01-dev/league-circuit`
- **URL & SHA:** `https://github.com/Hassan01-dev/league-circuit` @ `e67570998e3edc5036367e3f47457f4fe6c801a1` (cloned to scratch & inspected in full)
- **What It Genuinely Provides:** Complete Next.js `16.2.10` + React `19.2.4` + Tailwind v4 + Prisma 7 tournament platform with pure TypeScript format math (`src/lib/formats.ts` — round-robin, single elim with 3rd place, double elim, ladder, Swiss pairings; `src/lib/sports/standings.ts` — league tables + Buchholz tiebreaks), bracket UI (`src/components/bracket-view.tsx`), stage generator, and optional Deno WebSocket relay (`sockets/main.ts`).
- **Tech / DB / Realtime:** Next.js 16 + Prisma + PostgreSQL + Deno WebSocket relay.
- **Integration with TRC:** **Near-100% stack match** on the Next.js/React/Tailwind v4 layer! Reject its Prisma schema & Google OAuth (`auth.ts` violates TRC username-only rule), and directly adapt its MIT pure TypeScript math (`formats.ts` + `standings.ts`) and `BracketView` component pattern (already verified via our integration spike `src/lib/tournaments/brackets.ts` + `brackets.test.ts`).
- **Separate Third-Party Dependencies & Assets:** MIT license (`LICENSE`). Uses `lucide-react`, `recharts`, `zod`, `shadcn`/`@base-ui/react`, `tw-animate-css`. Contains `public/og-image.jpg` & `public/favicons/` — do not import branding images.

### 3.3 `Lawndlwd/quizz`
- **URL & SHA:** `https://github.com/Lawndlwd/quizz` @ `c3e013ece450e07d6e69e0fca217432fdf2fa20c` (cloned to scratch & inspected)
- **What It Genuinely Provides:** Clean React 19 + Express 5 + SQLite + Socket.IO real-time multiplayer quiz app. Includes rich scoring algorithms (`server/src/questionScoring.ts` — fill-in-blank normalization, ordering, matching, geo-distance), `QuestionDisplay`/`QuestionReveal`/`Podium`/`TimerBar`/`LeaderboardList`, and a small `PlinkoElimination` physics demo (`client/src/components/game/quizMaker/plinko.ts`).
- **Integration Verdict:** Reject Express+SQLite+Socket.IO monolith and anonymous join-by-code model (TRC requires authenticated Clan accounts for competitive leaderboards/prizes). Selectively reference/adapt pure helpers (`questionScoring.ts`, UI patterns like `TimerBar`/`QuestionReveal`/`Podium`). **Note on Plinko:** `plinko.ts` uses `Math.random()` (`spawnAbove` & frame-loop collision); TRC's Drop Zone (`src/lib/games/drop-zone.ts`) uses pure deterministic discrete state instead.
- **Separate Third-Party Assets & License Obligations (CRITICAL):**
  - `server/assets/opentdb.json` (1.19 MB) carries **`CC BY-SA 4.0`** (Creative Commons ShareAlike) from Open Trivia DB (`fetchOpenTdb.mjs:58`) — share-alike obligation if redistributed directly.
  - `server/assets/geo-bank.json` (54 KB) derives from Wikidata **CC0** (`fetchGeoBank.mjs:1`).
  - Uses `leaflet` (BSD-2-Clause) + OpenStreetMap tiles for map questions and `@fontsource-variable/*` (OFL).

### 3.4 `OpenQuester/OpenQuester`
- **URL & SHA:** `https://github.com/OpenQuester/OpenQuester` @ `8feac1ce50c46f9b4cc0c099358b4bbad82cf079`
- **What It Genuinely Provides:** Mature community Jeopardy/SIGame-style quiz game-show engine (`Express + TypeORM + Postgres + Redis + Socket.IO` backend, React 19 + Vite frontend) with extensive architectural specs (`docs/specs/buzzer-state-machine.md`, `docs/specs/game-state-matrix.md`, `server/docs/final-round-flow.md`).
- **Integration Verdict:** **Do NOT import the server** (requires Redis, TypeORM, S3/MinIO, InfluxDB, Discord SDK). **Reuse its exact buzzer fairness spec** (false-start lockouts, random-within-window vs first-wins, early showman unlock, spectator lock semantics) inside TRC's native `src/lib/games/game-show.ts`!
- **Separate Third-Party Obligations:** Root `LICENSE` is MIT, **but `server/package.json:848` lists `"license": "ISC"`** and includes `@discord/embedded-app-sdk`, `@influxdata/influxdb3-client`, `.siq` SIGame compatibility specs.

### 3.5 `jayesheuro/snakes-and-ladders`
- **URL & SHA:** `https://github.com/jayesheuro/snakes-and-ladders` @ `eca3f8071daf3586b688c49d5e1f26ce6c2596d0` (cloned to scratch & inspected)
- **What It Genuinely Provides:** Small student/LAN demo (`backend/src/gameLogic.js` 108 lines, `frontend/src/components/Board.jsx` 337 lines) using Express + Socket.IO + JSON file `db.json` + React 18 + Tailwind + `framer-motion`.
- **Integration Verdict:** **Rebuild natively (reference SVG geometry only).** Backend uses `Math.random()`, `db.json` flat file, and Socket.IO (insecure & incompatible with TRC). TRC's `src/lib/games/dice-race.ts` already implements deterministic SHA-256 dice, snake/ladder resolution, and quiz-gated unlocks cleanly; only `Board.jsx`'s SVG snake Bezier & ladder coordinate formulas (`squareToCenter`) are worth referencing if no license blocker exists.
- **License Risk:** **No `LICENSE` file exists anywhere in the repository** (root `package.json` merely states `"license": "ISC"`). Do NOT copy files verbatim unless explicitly cleared by author.

### 3.6 `quizdock/quizdock`
- **URL & SHA:** `https://github.com/quizdock/quizdock` @ `72ee31f75108c78fcd09fa63ce405588a8412578`
- **What It Genuinely Provides:** Heavy NestJS + Prisma + PostgreSQL + Redis + Socket.IO + Vite + TanStack + Keycloak/Authentik self-hosted Kahoot clone.
- **Integration Verdict:** **Reject as codebase; reference UX only.** Requires separate NestJS API + Redis + Keycloak/Authentik SSO (violates TRC username-only auth & single-stack discipline). Includes `@tiptap/*`, `@dnd-kit/*`, `@jsquash/webp`, `orval`, plus sample country trivia media under `apps/backend/samples/*`.

### 3.7 `raishack/smash-tournaments`
- **URL & SHA:** `https://github.com/raishack/smash-tournaments` @ `0af9cb25282064c8ecac37bd17c0641fa407c7d2`
- **What It Genuinely Provides:** Express + PostgreSQL + Firebase + start.gg + Kotlin Android + Swift iOS tournament manager focused on FGC/Smash/Fortnite events.
- **Integration Verdict:** **Reject.** `Hassan01-dev/league-circuit` is native Next.js 16 + React 19 + MIT without Firebase/start.gg bloat.
- **Third-Party Artwork/Trademark Blocker (`THIRD_PARTY_NOTICES.md`):** Bundles Smash Bros & Rivals of Aether character stock icons (`android/.../smash-stock-icons/*.png`) owned by Nintendo / Sega / respective rights holders — **strictly unusable in TRC**.

### 3.8 `boardgameio/boardgame.io`
- **URL & SHA:** `https://github.com/boardgameio/boardgame.io` @ `47adef2b46e375999931209ba7b41e9654c506e1`
- **What It Genuinely Provides:** Classic Koa + Redux + Immer + Socket.IO turn-based board-game framework.
- **Integration Verdict:** **Reject.** Runs an independent Koa HTTP/Socket.IO master server with Redux client-side reducer coupling (`random` plugin), fighting Next.js App Router Server Actions/Routes, Supabase Auth/RLS, and TRC's unified Postgres ledger + `ArenaEventEnvelope` log.

### 3.9 `phaserjs/phaser`
- **URL & SHA:** `https://github.com/phaserjs/phaser` @ `b700fd9639091b0f80945c58b18c430b145f60bc` (v4.3.0, MIT)
- **Integration Verdict:** **Defer / Avoid for V1.** Phaser adds ~1+ MB JS runtime (Canvas/WebGL + physics/tween engine) and forces imperative non-DOM scenes that double-bundle against TRC's React 19 UI and violate Low-Data goals. TRC's three 2D games (`Dice Race`, `Drop Zone`, `Roll & Drop`) + `Penalty Clash` work cleanly with `<40 KB` deterministic TypeScript engines + lightweight SVG / native `<canvas>` (dynamic-importable only if a richer mini-game later requires WebGL).

### 3.10 `owncast/owncast`
- **URL & SHA:** `https://github.com/owncast/owncast` @ `c0c4689007dfe879712a1f39a335cc84cc0f388a` (Go 1.26, MIT)
- **Integration Verdict:** **Reject.** Owncast is a Go + FFmpeg RTMP/HLS live video broadcast server (`web/ + webserver/ + services/`). TRC explicitly rules out hosting continuous video streaming (`PRD.md §6.1` + Mission §6.F Low-Data requirement) and already deep-links TikTok LIVE.

### 3.11 `novuhq/novu`
- **URL & SHA:** `https://github.com/novuhq/novu` @ `ebf790c9c4cab186e24dfaf56296a3466b6df4cb`
- **License Alert:** Root has **NO `LICENSE` file**; carries `LICENSE-MIT` AND **`EE-PACKAGES-LICENSE` (Novu Proprietary License prohibiting modification/commercial hosting without prior written Novu Corp approval)**.
- **Integration Verdict:** **Reject for V1.** Requires MongoDB + Redis + BullMQ workers (or paid Novu Cloud), whereas TRC already has a production-grade Postgres V2 Communications Hub (`20261230`–`20261269`) with Termii/Africa's Talking Nigeria SMS routing, Meta WhatsApp templates, daily Naira spend caps, and immutable consent audit logs. Fix TRC's 5 local worker/SW/Realtime gaps natively instead.

### 3.12 `BerriAI/litellm`
- **URL & SHA:** `https://github.com/BerriAI/litellm` @ `8ca38a2814932585e8cde7e8ce26c9fbf523a64f`
- **License Alert:** MIT outside `litellm/enterprise/` (`litellm/enterprise/LICENSE` is commercial).
- **Integration Verdict:** **Reject Python/Rust Proxy Server for V1.** Introducing a Python FastAPI/SQLAlchemy/Redis service violates Section 7 ("Do not introduce unnecessary microservices or new databases"). Instead, TRC's `src/lib/ai/guardrails.ts` defines a clean TypeScript `AiProviderAdapter` that calls server-side provider REST endpoints (Gemini / OpenAI / Anthropic) directly from Next.js API routes — and can point at a hosted OpenAI-compatible gateway URL later without touching application code.

---

## 4. Proven Integration Spikes Completed in This Window

| Spike | Upstream Source & Commit | TRC Target Module | Verification Result |
|---|---|---|---|
| **Spike 1: Penalty Clash + PaDi Shooter 89 Stage Bridge** | `CarlosSardo/padishooter89@a059b048843311b758cff2e732ec64b9f4b53e20` | `src/lib/games/penalty-clash.ts` | **PASS** (`src/lib/games/penalty-clash.test.ts` — 4/4 tests: all 81 zone pairs, center-hold save vs move-away goal, quiz speed/accuracy role assignment, both-wrong no-penalty, 800x600 coordinate cue parity, low-data stripping) |
| **Spike 2: Tournament Brackets & Heats Engine** | `Hassan01-dev/league-circuit@e67570998e3edc5036367e3f47457f4fe6c801a1` | `src/lib/tournaments/brackets.ts` | **PASS** (`src/lib/tournaments/brackets.test.ts` — 2/2 tests: 8-slot bye propagation + 3rd place progression, double elim, round-robin, Swiss, 3-player/5-player snake-seeded TRC qualification heats) |

---

## 5. Social Gaming Expansion Reuse & License Audit (`2026-12-11`, `feat/trc-social-gaming-expansion`)

| Component / Candidate | License & Compliance Verdict | TRC Implementation |
|---|---|---|
| **Emoji Picker (`frimousse@^0.4.0` + `emojibase-data`)** | **MIT** (React 19 + Next 16 compatible, lightweight, zero third-party CDN leaks) | Self-hosted `data.json`, `compact.json`, `messages.json` copied via `scripts/copy-emoji-data.mjs` (`postinstall`) to `public/emoji-data/en/` (`TrcEmojiStickerPicker.tsx`). Competing pickers (`emoji-picker-react`, `emoji-mart`) rejected to avoid duplicate bundles. |
| **Glicko-2 Skill Rating** | **Rejected GPL-3.0 (`animafps/glicko2.ts`)** -> Clean-room TRC implementation | `src/lib/progression/glicko2.ts` (`trc_glicko2_v1`) implemented natively under TRC proprietary codebase; verified by `glicko2.test.ts` & `player-level.test.ts`. |
| **TRC Slang Stickers & Simple Gifts Artwork** | **Original TRC Illustrations** (`Proprietary TRC Rights`, zero OpenMoji SA or Twemoji attribution traps, zero copyrighted brands/celebrities) | `57` custom SVG slang stickers (`public/stickers/trc/*.svg`) + `12` gift SVGs (`public/gifts/trc/*.svg`) via `scripts/generate-trc-social-assets.mjs`; unverified slang phrases explicitly tagged `pending_native_review` for native review in `/admin/stickers`. |
