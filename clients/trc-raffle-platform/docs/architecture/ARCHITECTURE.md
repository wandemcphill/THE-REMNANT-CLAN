# Architecture & Backend Integration Contracts

## 1. High-Level Architecture
- **Presentation Layer (`scenes/`, `ui/screens/`)**: Genuine 3D studio (`BroadcastStudio`), deterministic 3D wheel (`RaffleWheel`), 10 virtual cameras (`BroadcastCameras`), 3D broadcast host (`CharacterController`), and 20 integrated UI screens sharing `TRCTheme` and `TRCUIFactory`.
- **State & Coordination (`scripts/`)**:
  - `AppConfig`: Environment separation (`LOCAL_DEV`, `TESTING`, `STAGING`, `PRODUCTION`), WAT/UTC display preference, graphics quality presets (`Low`, `Medium`, `High`, `Ultra`), and `en-GB` localisation.
  - `ErrorHandler`: Structured logging with automatic redaction of tokens, passwords, and PII.
  - `ApplicationState`: Session auth, strictly separated `available_entry_balance` vs `withdrawable_prize_balance`, 7 daily draws, tickets, receipts, history, sponsored rounds, spectator chat/gifts, and `PillowfortStorage` persistence.
  - `NetworkManager`: Connection state monitoring, idempotent transaction dispatch & reconciliation, and `TRCEventSchemas` deduplication/ordering guard.
  - `AudioController`: Master/Music/Effects/Voice bus volumes, mute toggle, and browser/iOS audio unlock.
  - `RaffleManager`: High-level coordinator between transactional screens and 3D broadcast presentation.

## 2. Backend Integration Boundary (`integration/`)
- `TRCApiContracts`: Translates backend JSON responses into internal Godot models (`adapt_draw`, `adapt_broadcast_outcome`, `adapt_verification_record`).
- `TransactionContract`: Enforces idempotency keys (`idempotency_key`), unique `transaction_id`, and safe reconciliation states (`READY`, `INSUFFICIENT_BALANCE`, `PROCESSING`, `PENDING_CONFIRMATION`, `SUCCESS`, `FAILED`, `NETWORK_INTERRUPTED`, `RECONCILIATION_REQUIRED`).
- `TRCEventSchemas`: Validates all 17 event types (`draw.opened` through `gift.received`) and rejects duplicates or out-of-order sequence numbers.
- `AuthSessionManager`: Role-based permission checks (`GUEST`, `PLAYER`, `SPONSOR`, `CHIEF_MODERATOR`, `ADMIN`) and sponsor publishing governance (Chief Moderators may only publish on a sponsor's behalf with an explicit backend mandate).

## 3. Seven Daily Draws
Configured in `data/draw_templates/daily_draws.json` (backend-overridable, not hardcoded to weekdays):
1. Draw 1 — 100 TRC
2. Draw 2 — 500 TRC
3. Draw 3 — 700 TRC
4. Draw 4 — 1,000 TRC
5. Draw 5 — 3,000 TRC
6. Draw 6 — 5,000 TRC
7. Draw 7 — 10,000 TRC
