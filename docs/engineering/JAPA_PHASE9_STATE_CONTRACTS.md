# JAPA Phase 9 — Settings, Telemetry, Notices, Directory & Launch Readiness

**Schema:** `japa.phase9.production.v1` · **Path:** `src/lib/japa/phase9/` · **Status:** ACCEPTED / MOUNTED (Studio `c03f5ed`)

The package is Studio's implementation (supersedes TRC's initial draft).

## Isolation
No Coin/wallet/raffle. World characters are scripted personas. **Telemetry consent defaults OFF** and is strictly opt-in. Adult-only (>= 18).

## Features
Live audio volume/mute, graphics quality (`low` / `medium` / `high`), accessibility (reduced motion, high-contrast HUD, large font), content comfort filters, district notice board, multi-city World-Character Directory (follow / meet / offline trajectories), validated feedback kiosk, launch-readiness view.

## Host port
`JapaPhase9HostPort`: `loadProductionState`, `applyPhase9Action`, `listLaunchReadinessChecks()`.
TRC wrapper: `src/lib/japa/trcPhase9HostPort.ts` (`local_predictive`, mirrors to saveBlob `phase9Production`; HTTP route `/api/japa/production` pending).

Note: Studio's launch-readiness list is a baseline for the Studio module only; TRC production sign-off (auth, HTTP authority, moderation backend for safety/feedback reports, telemetry sink) remains a TRC task.

## Studio UI
`ProductionPanel` (key `O`), 3D east-promenade Notice & Feedback Kiosk. Interactions: `japa:{city}:{district}:production:notice_board | feedback_kiosk`.
