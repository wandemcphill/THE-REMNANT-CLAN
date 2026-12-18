# TRC Board Games (Scrabble & Checkers) Architecture

Authoritative multiplayer Scrabble and Checkers / Draughts inside The Remnant Clan (`TRC`), reusing the existing TRC Coin double-entry ledger (`public.trc_coin_post_transaction`), existing TRC member profiles/authentication, and TRC Gifting (`GiftPickerModal` / `GiftStageOverlayHost`).

## Runtime Feature Flags (Fail Closed by Default)

- `TRC_BOARD_GAMES_ENABLED=0` (default): All `/api/board-games/*` routes fail closed (`503`) unless explicitly enabled (`TRC_BOARD_GAMES_ENABLED=1` and `TRC_BOARD_GAMES_REAL_VALUE`). Note: Free rooms and Solo AI work once `TRC_BOARD_GAMES_ENABLED=1`, while TRC Coin buy-in rooms additionally require `TRC_BOARD_GAMES_REAL_VALUE=1` AND per-game DB `wagering_enabled=true`.
- Never store or expose private Scrabble racks or tile bags to spectators or non-owning players (`sanitizeScrabbleStateForViewer` masks hidden tiles server-side; all 17 `public.trc_board_*` tables deny `anon`/`authenticated` via RLS + revoked table privileges).

## Authoritative Ledger & Escrow Model (`20261380_trc_board_games.sql`)

- Platform escrow account: `platform:trc_coin:board_escrow` (seeded in `public.trc_coin_accounts`).
- All coin movement runs solely through `public.trc_board_post(jsonb)` -> `public.trc_coin_post_transaction(jsonb)`:
  - `board_entry_hold`: debits `user:<uuid>:trc_coin`, credits `platform:trc_coin:board_escrow`.
  - `board_entry_refund`: debits `platform:trc_coin:board_escrow`, credits `user:<uuid>:trc_coin`.
  - `board_commission`: debits `platform:trc_coin:board_escrow`, credits `platform:trc_coin:fee` (configurable `commission_bps`, default `1000` = 10%).
  - `board_prize_payout`: debits `platform:trc_coin:board_escrow`, credits `user:<uuid>:trc_coin:withdrawable_prize`.
- Every posting is keyed by `idempotency_key` in `public.trc_board_ledger_refs` so duplicate holds, duplicate refunds, and duplicate payouts are structurally impossible.

## Scheduled Sweeper & Render/CI Operations

- `.github/workflows/trc-board-games-sweep.yml` runs every 5 minutes against `POST /api/board-games/process-due` using `TRC_APP_URL` and `TRC_FINANCE_WORKER_SECRET` (`x-trc-worker-secret` header), plus `BoardGameService.processDue()` executes opportunistically during live requests and via `/admin/board-games` manual sweep trigger.
- `scripts/db/board-games-migration.test.mjs` runs in `.github/workflows/trc-pr-validation.yml` after `replay-migrations.mjs` to assert zero-sum ledger behavior, atomic seat & matchmaking locking, CAS versioning, idempotent results, and complete client-role isolation.
