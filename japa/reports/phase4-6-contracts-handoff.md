# Phases 4–6 Contracts — Handoff to Google AI Studio

**From:** TRC / Grok  
**To:** Google AI Studio JAPA builders  
**Date:** 2026-12-15  
**Batch:** Relationships → Phone/Presence → Shared soft social ledger

## You can start Phase 4–6 presentation now

| Phase | Schema | Package | Contract doc |
| --- | --- | --- | --- |
| 4 | `japa.phase4.relationships.v1` | `src/lib/japa/phase4/` | `docs/engineering/JAPA_PHASE4_STATE_CONTRACTS.md` |
| 5 | `japa.phase5.social.v1` | `src/lib/japa/phase5/` | `docs/engineering/JAPA_PHASE5_STATE_CONTRACTS.md` |
| 6 | `japa.phase6.shared.v1` | `src/lib/japa/phase6/` | `docs/engineering/JAPA_PHASE6_STATE_CONTRACTS.md` |

## What to build

1. **Phase 4:** Emotion HUD, bond list, consent/boundary editor, social venue interactions, memory timeline. Adult-only.
2. **Phase 5:** In-world phone (contacts/messages/discover/events/presence), plaza board + lobby nodes. Local predictive lobby OK until TRC realtime.
3. **Phase 6:** Host/attend shared events, soft gifts, soft ledger HUD labeled as **favor** — never Coin/wallet.

## What not to invent

- TRC Coin, wallet, raffle, salary, tuition, shop prices  
- Alternate skill/consent/favor formulas  
- Under-18 romance or discovery subjects  
- Authoritative multiplayer server behavior on the client  

## Temporary prediction

Use `LocalPredictivePhase4/5/6HostPort` until `/api/japa/relationships`, `/api/japa/social`, `/api/japa/shared` ship.

## Stop

Do not start Phase 7–9 until TRC authors those contracts.

## TRC return (2026-12-16)

Studio `0.9.0-phase4-6-social-favor` (`5a042e2`) mounted in TRC — see `japa/reports/phase4-6-acceptance.md`.
