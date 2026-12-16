# TRC Ludo 3D — The Remnant Clan

A complete, polished, playable **3D Ludo** board game built for **The Remnant Clan (TRC)** in Godot 4 (`gl_compatibility` / WebGL2), supporting **Classic Ludo (1 Die)** and **Naija Ludo (2 Dice)** with local multiplayer, 3-tier CPU opponents, 8 visual themes, knockout tournaments (8/16/32), private room lobby prototypes, persistent statistics, and a 100% rendering-independent rules engine.

---

## 1. Architecture & Decoupled Rules Engine

All game rules live cleanly under `scripts/engine/` with **zero dependency** on 3D nodes, scenes, or rendering:

- `scripts/engine/ludo_types.gd` — Enums (`PlayerColor`, `RulesetId`, `Difficulty`, `TurnPhase`), `RulesetConfig`, `PlayerConfig`, `TokenState`, `LegalMove`.
- `scripts/engine/ludo_board_coords.gd` — Traditional 15×15 Ludo grid mapping (52-square clockwise outer track, 4 starting indices, 4 home lanes, 4 bases, 4 finishing triangles).
- `scripts/engine/ludo_engine.gd` — Deterministic, serialisable state machine (`setup_match`, `roll_dice`, `get_legal_moves`, `apply_move`, `get_state_dict`).
- `scripts/engine/ludo_ai.gd` — Pure local computer opponents (`Easy`, `Normal`, `Hard`) with zero external APIs.
- `scripts/engine/ludo_tournament.gd` — Knockout bracket manager for 8, 16, and 32 participants (max 4 players per match).

### 3D Rendering & UI Layer
- `scenes/main_menu.tscn` & `scripts/ui/main_menu_controller.gd` — Live rotating 3D Ludo board backdrop + 6-tab hub (Quick Play, Play Computer, Private Rooms, Tournaments, Themes, Statistics).
- `scenes/ludo_match.tscn` & `scripts/game/ludo_match_controller.gd` — 3D match controller, tabletop camera (3D & Top-Down toggle), responsive mobile/desktop HUD, pause & victory modals.
- `scripts/game/ludo_board_3d.gd` — Genuine 3D Ludo board geometry with raised frame, individual tiles, sunken bases, coloured home lanes, central 3D finishing mosaic, and toggleable safe-square star emblems.
- `scripts/game/ludo_token_3d.gd` — Multi-tier 3D pawn tokens with hop, capture knockback, home celebration, and pulsing legal-move rings.
- `scripts/game/ludo_dice_3d.gd` — Genuine 3D dice with recessed pips on all 6 faces and exact face settlement.

---

## 2. Detailed Rules Specification

### A. Classic Ludo — One Die (`classic-1.0`)
1. One 6-sided die rolled per turn.
2. A token leaves its base only on a roll of `6`.
3. Clockwise movement around the 52-square outer track into the 5-square coloured home lane and central finishing area (progress `0..56`).
4. Rolling `6` grants an extra roll.
5. Three consecutive `6`s trigger a penalty, cancelling the 3rd six and ending the turn.
6. Marked safe squares (`[0, 8, 13, 21, 26, 34, 39, 47]`) protect tokens from capture.
7. Two or more tokens of the same player on an outer track square form a protective block that opponents cannot land on or pass over.
8. Landing on an unprotected opponent token sends it back to base (`-1`); the capturing token remains on the square.
9. Exact count required to reach Home (`56`). First player with 4 tokens Home wins.

### B. Naija Ludo — Two Dice (`naija-1.0`)
1. Two distinct 6-sided dice rolled together (`[d1, d2]`).
2. Each die is an independent movement value; players may use both dice sequentially on the same token or split them across different tokens.
3. Players must use any die for which a legal move exists; unusable dice are forfeited.
4. A `6` on either die releases a token from base; the other die can move that newly released token or another token.
5. Double `6` grants an additional roll (including repeated double sixes).
6. **No safe squares** on the outer track (`safe_squares = []`) and **no protective blocks** (`enable_blocks = false`).
7. **Naija Capture Rule**: Landing exactly on an opponent token (including on intermediate sequential landings or entering onto an occupied starting square) sends the opponent back to base **and sends the capturing token directly to its own Home (`56`)**.
8. Passing an opponent does not capture. Exact movement required to finish (`56`). First player with 4 tokens Home wins.

---

## 3. Rules Configuration Reference (`LudoTypes.RulesetConfig`)

| Field | Classic Default | Naija Default | Description |
| :--- | :--- | :--- | :--- |
| `ruleset_id` | `0` (`CLASSIC`) | `1` (`NAIJA`) | Ruleset identifier |
| `version` | `"classic-1.0"` | `"naija-1.0"` | Version recorded on every match |
| `dice_count` | `1` | `2` | Number of 6-sided dice |
| `release_values` | `[6]` | `[6]` | Die values that release a token from base |
| `extra_roll_on_six` | `true` | `false` | Grant bonus roll on single 6 |
| `extra_roll_on_double_six` | `false` | `true` | Grant bonus roll on double 6 |
| `three_sixes_penalty` | `true` | `false` | Forfeit turn on 3 consecutive 6s |
| `safe_squares` | `[0,8,13,21,26,34,39,47]` | `[]` | Outer track indices immune to capture |
| `enable_blocks` | `true` | `false` | 2+ friendly tokens block opponent movement |
| `capture_sends_capturer_home` | `false` | `true` | Capturing token goes directly to Home (`56`) |
| `capture_on_start_entry` | `false` | `true` | Releasing onto occupied start square triggers capture |
| `exact_home_finish` | `true` | `true` | Require exact count to land on Home (`56`) |

---

## 4. Backend & Multiplayer Integration Specification

To connect TRC Ludo 3D to a live TRC authoritative server:
1. **Server Authority**: Run the exact rules engine logic on the server. Clients never roll authoritative dice; they send `{ "type": "REQUEST_ROLL", "match_id": "..." }` and `{ "type": "SELECT_MOVE", "match_id": "...", "token_index": 0, "die_index": 0 }`.
2. **State Synchronisation**: `LudoEngine.get_state_dict()` produces a JSON-serialisable snapshot containing `match_id`, `ruleset` (with `version`), `players`, `tokens`, `current_player_idx`, `phase`, `rolled_dice`, `remaining_dice`, and `winner_color`.
3. **Matchmaking Ruleset Isolation**: Matchmaking queues must partition strictly by `ruleset_id` + `version` so Classic and Naija players are never matched together.
4. **Cosmetic Independence**: `GameState.selected_theme_id` is strictly client-side; players with different themes share identical logical coordinates.
5. **Private Rooms & Tournaments**: Replace the mock room/tournament methods in `MainMenuController` and `LudoTournament` with WebSocket / REST calls returning match IDs and verified winners.

---

## 5. Asset Manifest

- `assets/avatars/avatar_1.png`, `assets/avatars/avatar_2.png` — Custom player portrait avatars.
- `assets/audio/bgm_lounge.ogg` — Original modern Afrobeat acoustic lounge background music.
- `assets/audio/dice_roll.wav` — Tactile wood-on-wood multi-bounce dice clatter.
- `assets/audio/token_hop.wav`, `token_release.wav`, `token_capture.wav`, `token_home.wav`, `victory.wav`, `ui_click.wav`, `turn_skip.wav` — Crisp wood & marimba SFX.
- `assets/fonts/NotoSans-Bold.ttf`, `VarelaRound-Regular.ttf`, `NotoSansSymbols2-Regular.ttf`, `NotoEmoji-Regular.ttf` — SIL OFL typography with symbol fallbacks.

---

## 6. Known Limitations (Prototype Scope)

- Online public matchmaking, private room networking, and multi-user tournament orchestration are mocked locally with backend-ready interfaces.
- Premium theme unlocking uses demo local ownership state (`PillowfortStorage`) with no real TRC Coin wallet or payment processing.
