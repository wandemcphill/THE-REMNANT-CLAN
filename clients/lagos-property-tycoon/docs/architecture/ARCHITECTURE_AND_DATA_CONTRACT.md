# Architecture & Authoritative Data Contract

## 1. Strict Presentation vs Logic Separation
```
┌──────────────────────────────────────────────────────────────────────┐
│ TRC Platform Backend (Authoritative)                                 │
│  • Wallet / TRC Coin Ledger  • Match State Machine  • RNG / Dice     │
│  • Tournament Bracket Engine • Chat Moderation      • Gift Billing   │
└───────────────────┬─────────────────────────────────▲────────────────┘
                    │ Versioned PropertyGameData      │ GameActionRequest
                    ▼ (snapshotVersion + stateHash)   │ (intent only)
┌──────────────────────────────────────────────────────────────────────┐
│ Presentation Client                                                  │
│  • Godot 4: LagosPropertyTycoonRoot + TrcWebBridge                   │
│  • React:   <LagosPropertyTycoonVisual data lowData muted            │
│                                        onGameAction />               │
└──────────────────────────────────────────────────────────────────────┘
```

## 2. Authoritative Snapshot Schema (`PropertyGameData`)
Top-level fields consumed identically by both React (`src/engine/types.ts`) and Godot (`res://scripts/presentation/lagos_property_tycoon_root.gd`):
- `matchId: string`
- `roomCode: string`
- `snapshotVersion: number` — monotonically incremented on every authoritative mutation.
- `stateHash: string` — deterministic FNV-1a / SHA checksum of canonical match state, surfaced in pause/resume verification UI.
- `serverTimestampUtc: string` — authoritative UTC clock used by `SeasonalEventScheduler` (client OS clock is ignored).
- `phase: 'LOBBY' | 'ACTIVE' | 'PAUSED' | 'FINISHED'`
- `economyMode: 'FRIENDLY' | 'EQUAL_CAPITAL' | 'CAPITALIST'`
- `completionObjective: 'TIMED_CHAMPIONSHIP' | 'BANKRUPTCY_CHAMPIONSHIP'`
- `remainingSeconds: number`
- `turnNumber: number`
- `activePlayerId: string`
- `localPlayerId: string`
- `isSpectator: boolean`
- `dice: [number, number]`
- `players: PlayerState[]` — cash, TRC Coin stake, net worth, tile index, prison status (`NONE | KIRIKIRI | IKOYI`), bail amount, Ara3DGen character asset ID.
- `properties: Record<string, PropertyOwnershipState>` — ownerId, tier (`0..4`), utilities installed, mortgaged flag.
- `activeEvent: ActiveEventState | null` — Omo Onile, Agbero, Lagos Babe Tax, Ileya, Christmas, Owambe, Utility, or Checkpoint event with typed choice options.
- `activePrisonTransit: PrisonTransitState | null` — `YELLOW_DANFO -> KIRIKIRI` or `WHITE_KOROPE -> IKOYI` with theatrical headline banner.
- `activeTrafficZones: TrafficZoneState[]` — congested Lagos districts restricting roll movement.
- `activeCheckpoints: CheckpointState[]` — active Police Checkpoints (blinking red/blue lights) and Agbero Toll Gates.
- `pendingTrades: TradeOffer[]` — hidden from spectators (`isSpectator === true`).
- `pauseState: UnanimousPauseState` — `NONE | PAUSE_REQUESTED | UNANIMOUS_PAUSE_CONFIRMED | WAITING_FOR_PLAYERS | ALL_PLAYERS_READY | GAME_RESUMED`.
- `tournament: TournamentState` — 32-entrant multi-table bracket state.
- `playerChat: ChatMessage[]` & `spectatorChat: ChatMessage[]` — strictly separated channels.
- `activeGiftAnimations: GiftAnimationEvent[]` — cosmetic-only gift cues.

## 3. Formal Client Intents (`GameActionRequest`)
Clients never mutate cash, ownership, or turn counters directly. They emit:
- `ROLL_DICE`
- `BUY_PROPERTY` / `DECLINE_PROPERTY`
- `UPGRADE_PROPERTY` / `INSTALL_UTILITY` / `TOGGLE_MORTGAGE`
- `RESOLVE_EVENT_CHOICE`
- `PAY_PRISON_BAIL` / `ROLL_PRISON_ESCAPE` / `SERVE_PRISON_TURN`
- `PROPOSE_TRADE` / `RESPOND_TRADE`
- `REQUEST_CAPITALIST_TOPUP` (requires server wallet verification)
- `REQUEST_PAUSE` / `APPROVE_PAUSE` / `MARK_READY_TO_RESUME`
- `CREATE_ROOM` / `JOIN_TOURNAMENT_TABLE`
- `SEND_PLAYER_CHAT` / `SEND_SPECTATOR_CHAT` / `SEND_COSMETIC_GIFT`
- `SET_CAMERA_PRESET` / `TRIGGER_DEMO_SCENARIO` (demo adapter only)
