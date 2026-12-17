# TRC WHOT ARENA - Engineering Handover

Status: implemented and verified locally; **ships switched off** (`TRC_WHOT_ENABLED=0`, `TRC_WHOT_REAL_VALUE=0`). Real-value play additionally needs a database switch and per-player clearance (below), so it cannot turn on by accident.

Route: `/games/whot-arena` (deep links: `/quick`, `/rooms[/<id|code>]`, `/match/<id>`, `/spectate/<id>`, `/tournaments`, `/leaderboard`, `/stats`). Staff desk: `/admin/whot-arena`.

## Source of the game and what was kept

The game came from the standalone "TRC WHOT ARENA" Vite app (zip). Its deterministic Whot engine, 20-level AI, four card themes, Rule Studio, Nigerian announcer, Web Audio SFX, 3D lounge/avatars/cards and billboard TV are preserved and live in `src/lib/games/whot/*` and `src/games/trc-whot-arena/*`. Everything that pretended to be a platform (demo wallet, demo rooms/tournament/leaderboard, local FIFO queue, fake gifts, coin-paying missions, fake "recent prizes") was removed and replaced by TRC services.

Avatar models in `public/assets/avatars/{glb,ara}` (MakeHuman + Ara 3D exports, 10 characters) are used as licensed assets. That confirmation is from the project owner.

Removed on purpose: **Daily Missions & Achievements coin rewards** (they minted coins from nothing, which TRC forbids). The progression library remains in `src/lib/games/whot/progression/` for a future, finance-approved reward budget; only cosmetic *style tokens* (1 per finished match, not convertible to money) survive in the Avatar Studio.

## Architecture

```
Browser  /games/whot-arena (client-only three.js)  ── intents ──>  /api/whot/*  ── services ──>  store (Supabase | in-memory rehearsal)
   │  per-viewer projection <──────────────────────────────────┘                     │
   └─ GiftPickerModal / GiftStageOverlayHost (existing TRC gift engine, context `whot_arena`)  └─ trc_coin_post_transaction (existing ledger)
```

- **Server-authoritative.** `src/lib/whot/match-service.ts` runs every shuffle, deal, rule and timer with a 128-bit-entropy RNG (`WideRNG`). The client sends *intents* only (`play_card`, `draw_card`, `declare_whot_shape`, `announce_last_card`, `start_next_round`, `resign`) with a `clientActionId` (idempotent) and an HMAC seat token (only its hash is stored). Commits are compare-and-set on `state_version`.
- **Per-viewer projections.** `toPlayerView` shows the viewer's own hand and nothing else; `toSpectatorView` shows no hands, no market order, seed `0`, no entropy. Hidden cards are `hidden_*` placeholders.
- **Timers and reconnect.** Turn timer and reconnect grace come from DB settings. Missed turns auto-play; repeated misses or a long disconnect forfeit the seat; a hard match-duration cap prevents zombie tables. Due work is also settled lazily whenever a client reads a stale match, so a late sweeper never blocks play.
- **Tables:** `trc_whot_*` (migration `20261360_trc_whot_arena.sql`, harness `scripts/db/whot-migration.test.mjs`). RLS on, no client write grants; everything goes through service-role routes and SECURITY DEFINER RPCs.

## Money (TRC wallet and ledger only)

- Stakes are **reserved** (wallet -> `platform:trc_coin:whot_escrow`) when a player joins a paid queue/room/tournament, **returned** on cancel/leave/expiry, and **settled** at the end: one payout posting per winner and one commission posting (`platform:trc_coin:fee`).
- Commission is a **fixed 10%** in code (`MANDATORY_HOUSE_COMMISSION_BPS = 1000`). No UI, room creator or admin setting can change it. Payouts always sum exactly to the net pool (largest-remainder rounding).
- Idempotency keys: `whot:entry:<id>:hold|refund`, `whot:match|tournament:<id>:payout:<userId>`, `...:commission`. An ambiguous ledger failure leaves the item *pending* (never guessed as failed or succeeded); the sweeper retries it. `settlePot` verifies totals before posting.
- No minting, no new currency, no withdrawals added. Paid tables never contain computer players and never mix stakes.
- **Three independent gates for real value**: env `TRC_WHOT_REAL_VALUE=1`, DB setting `paid_enabled=true` (staff desk), and a staff-recorded age + jurisdiction clearance for each paying player. The rehearsal (in-memory) runtime has no poster at all, so it can only host free play.

## Social, gifts, ads, notifications

- **Gifts** use the existing catalogue/wallet/ledger/animation engine: `GiftPickerModal` (`contextType="whot_arena"`, `contextId=<matchId>`) and `GiftStageOverlayHost`. Authorisation lives in `src/lib/gifts/gift-context-auth.ts` (players and spectators of a real match); broadcast channel `arena:<id>:public`, event `match_gift`. Gifts are cosmetic and never affect the engine. Per-user *mute gifts* and *reduce effects* are stored in the Whot preferences.
- **Chat/emoji/stickers**: `/api/whot/matches/:id/social`. Player and spectator channels are separate and enforced server-side; rate limited and moderated; `report` creates a dispute for staff.
- **Billboard TV**: `GET /api/whot/ads` returns only active `arena_sponsor` creatives with an approved, in-window `trc_sponsorship_entitlements` row. With none, the TV shows labelled TRC house promos. Sponsors never show during a live hand (only lobby, round break, results); impressions go to the existing `/api/arena/ads/telemetry` with surfaces `waiting_room | round_break | results`. The TV says `SPONSORED` for real advertisers.
- **Notifications**: `trc_notifications` kind `competition_status` (booked competition starting, seat offered from the waiting list, cancellation/refund).

## Runtime flags

| Variable | Default | Meaning |
| --- | --- | --- |
| `TRC_WHOT_ENABLED` | `0` | Master switch for pages and player APIs. The staff desk uses its own Supabase runtime and works while this is `0`. |
| `TRC_WHOT_REAL_VALUE` | `0` | Allows TRC Coin stakes. Needs finance/legal sign-off, plus DB `paid_enabled` and per-player clearance. |
| `TRC_WHOT_SESSION_SECRET` | generated by Render | HMAC key for seat tokens (falls back to `TRC_ARENA_RNG_SALT`). |
| `TRC_ARENA_DB_ENABLED` | `0` | Selects the Supabase store. Without it the in-memory rehearsal store is used (dev/tests only, free play only). |
| `TRC_FINANCE_WORKER_SECRET` | existing | Authenticates the sweeper. |

## Operations

- **Sweeper**: `.github/workflows/trc-whot-sweep.yml` calls `POST /api/whot/process-due` every 5 minutes (turn timeouts, forfeits, queue/room expiry, tournament launch/advance, refund and payout retries). Needs repo secrets `TRC_APP_URL` and `TRC_FINANCE_WORKER_SECRET`.
- **Staff desk**: `/admin/whot-arena` - online switch, paid-table gate, stake tiers, timers, escrow and pending-settlement counters, paid-play eligibility, suspensions, disputes. Settings changes are audited by a DB trigger.
- **Rollback**: set `TRC_WHOT_ENABLED=0`. Held stakes are refunded by the sweeper (idempotent). The schema only adds `trc_whot_*` objects; rollback notes are in the migration header.

## Tests

| Check | Command |
| --- | --- |
| Engine, views, forfeit, RNG, tournament resolver, client libs | `npx vitest run src/lib/games/whot src/games/trc-whot-arena` |
| Services (matches, queue, rooms, tournaments, social, escrow/settlement, conservation under ledger failures) | `npx vitest run src/lib/whot` |
| Database (RLS, grants, RPCs, CAS, escrow wrapper, settings audit) | replay migrations into a scratch Postgres, then `TRC_TEST_DATABASE_URL=... node scripts/db/whot-migration.test.mjs` |
| Types | `npx tsc --noEmit` |

## Known limits

- Saved Rule Studio rulesets can be used when hosting a free friendly room. Paid tables and competitions stay on the built-in approved rulesets.
- A sponsor billboard opens its approved link and records a click. House promos are not links. Clicks are only possible on the lobby, round-break and results screens.
- Real-device mobile frame rate has not been profiled. Graphics quality (`auto/high/balanced/low`) and low-data mode for gifts exist.
- A pre-existing replay failure in `20261332_trc_gift_engine_catalogue.sql` is unrelated to this work.
