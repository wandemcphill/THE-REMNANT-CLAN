# The Remnant Clan (TRC) Raffle Platform — Godot 4

A production-structured **Godot 4** 3D television broadcast studio and daily raffle platform for **The Remnant Clan (TRC)**, written in typed GDScript (`en-GB`, West Africa Time / WAT).

## Fundamental Architecture Rule

> **THE TRC BACKEND DECIDES THE RAFFLE RESULT. THE GODOT WHEEL PRESENTS THE RESULT. THE BACKEND VERIFIES THE RESULT. THE FINANCIAL LEDGER RECORDS THE RESULT.**

- The Godot 3D raffle wheel (`scripts/wheel_controller.gd`) is strictly a deterministic presentation component driven by backend-supplied `winnerIndex` and `settledWinners[]`.
- Client-side random number generation is **never** used as raffle prize authority.
- **Available Entry Balance** (non-withdrawable, including the manual **5 TRC** daily claim) is kept strictly separate from **Withdrawable Prize Balance** (credited only after backend verification and settlement).
- All demonstration transactions are clearly labelled **MOCK DEMONSTRATION** and use idempotent request keys (`TransactionContract`) with safe reconciliation recovery.

## Project Structure

- `scenes/` — `main_app.tscn`, `broadcast_studio/broadcast_studio.tscn`, `raffle_wheel/raffle_wheel.tscn`, `broadcast_cameras/broadcast_cameras.tscn`
- `scripts/` — Autoloads (`app_config.gd`, `error_handler.gd`, `application_state.gd`, `network_manager.gd`, `audio_controller.gd`, `raffle_manager.gd`) and 3D controllers (`broadcast_controller.gd`, `wheel_controller.gd`, `winner_reveal_controller.gd`, `camera_controller.gd`, `character_controller.gd`, `main_app.gd`)
- `ui/` — Shared `TRCTheme`, `TRCUIFactory`, `SettingsModal`, and all 20 integrated screens under `ui/screens/`
- `integration/` — `api_contracts/`, `mock_responses/`, `event_schemas/`, `authentication/`, `transaction_contracts/`
- `data/` — `draw_templates/daily_draws.json`, `sponsors/sponsored_rounds.json`, `broadcast_presets/camera_presets.json`, `localisation/en_gb.json`
- `assets/` — Blender-modelled `.glb` 3D studio, mechanical wheel, and humanoid host; generated broadcast theme & studio ambience; synthesised SFX WAVs; OFL fonts
- `tests/` — Automated `unit/`, `integration/`, and `presentation/` test suites
- `docs/` — Architecture, Backend API Contracts, Build & Export, Testing Guide, and Production Release Checklist
- `export_presets.cfg` — Repeatable Android APK, Android AAB, Linux Desktop, and Windows Desktop presets (zero embedded secrets)

## Running & Testing

1. Open this folder (`clients/trc-raffle-platform`) in Godot 4.5+ (using `GL Compatibility` renderer for WebGL2, Android, and Desktop parity).
2. Press **Play** to launch `scenes/main_app.tscn`.
3. Use the left navigation rail to explore all **20 integrated screens**, purchase mock tickets, switch all **10 virtual studio cameras**, spin the deterministic 3D wheel, trigger the **16-step cinematic winner reveal**, and test network offline/timeout reconciliation via **Settings**.

### TRC platform wiring

| Environment (`AppConfig`) | API base | Mock? |
|---------------------------|----------|-------|
| `LOCAL_DEV` | `http://localhost:3000/api` | yes (default) |
| `TESTING` | `http://localhost:3000/api` | **live** facades |
| `STAGING` / `PRODUCTION` | `https://theremnantclan.com/api` | **live** facades |

Live mode calls TRC Next.js routes under `/api/v1/raffles/*`, `/api/v1/users/me/*`, and `/api/v1/auth/*`. Those facades wrap existing `trc_raffle_*` RPCs — the backend remains the sole prize authority; the 3D wheel only presents `winnerIndex`.

For desktop Godot against a signed-in TRC session, set a Supabase access token via `NetworkManager.set_access_token("<jwt>")` before refreshing. Web exports can rely on shared cookies when hosted on the same origin.

See `docs/release/RELEASE_CHECKLIST.md` for outstanding production backend and signing certificate configuration.
