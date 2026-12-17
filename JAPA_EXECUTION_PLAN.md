# JAPA Execution Plan (TRC-hosted)

**Active phase:** Phase 0–9 mounted — all phases server-authoritative, 18+ gate live; next: Studio quest rewards, moderation, telemetry  
**Status:** Phase 0–9 mounted in TRC (`JapaWorldModule` `1.0.0-phase9-complete`). Automated checks green; owner visual pass pending for Phases 7–9.  
**Last updated:** 2026-12-16  
**Evidence:** `japa/reports/phase3-acceptance.md`, `japa/reports/phase4-6-acceptance.md`, `japa/reports/phase7-9-acceptance.md`, `japa/reports/studio-phase7-9-handoff.md`  
**Studio source:** https://github.com/wandemcphill/JAPA (`7fa5c0c`)

| Contracts | Path | Schema | Status |
| --- | --- | --- | --- |
| Phase 2 | `src/lib/japa/phase2/` | `japa.phase2.vitals.v1` | mounted |
| Phase 3 | `src/lib/japa/phase3/` | `japa.phase3.identity.v1` | mounted |
| Phase 4 | `src/lib/japa/phase4/` | `japa.phase4.relationships.v1` | mounted |
| Phase 5 | `src/lib/japa/phase5/` | `japa.phase5.social.v1` | mounted |
| Phase 6 | `src/lib/japa/phase6/` | `japa.phase6.shared.v1` | mounted |
| Phase 7 | `src/lib/japa/phase7/` | `japa.phase7.ventures.v1` | mounted |
| Phase 8 | `src/lib/japa/phase8/` | `japa.phase8.consequences.v1` | mounted |
| Phase 9 | `src/lib/japa/phase9/` | `japa.phase9.production.v1` | mounted |

## Owner decisions

- Phase 0–6 Studio export: **accepted** and mounted at `/japa`.
- Soft ledgers only (Favor, ventureStanding, civicStanding, societyStanding) — **not** TRC Coin / wallet / raffle.
- Phase 7–9: contracts authored by TRC, built by Studio as one batch, pulled and mounted (Studio shapes are the runtime source of truth).

## Phase roster

| Phase | Goal | Status |
| --- | --- | --- |
| 0–3 | Foundation → identity/career | **COMPLETE (mounted)** |
| 4 | Relationships, family and emotional life | **COMPLETE (mounted)** |
| 5 | Phone, social discovery and district presence | **COMPLETE (mounted)** |
| 6 | Shared social life and soft Favor ledger | **COMPLETE (mounted)** |
| 7 | Ventures, housing, travel and migration (soft standing) | **COMPLETE (mounted)** |
| 8 | Civic consequences, safety, ageing and legacy | **COMPLETE (mounted)** |
| 9 | Global society, settings, telemetry consent, production readiness | **COMPLETE (mounted)** |

## TRC mount summary

- Route: `/japa`
- Module: `src/games/japa/studio/`

- Ports: `TrcPhase2HostPort` … `TrcPhase9HostPort`

## Stop rule

Do **not** wire TRC Coin / wallet into any JAPA phase.  
Do **not** build Phase UI in TRC beyond mounting the Studio module.

## Age gate and server authority (TRC-owned)

- **18+ gate.** JAPA asks for a self-declared date of birth once (/api/japa/age). It is stored on japa_players, locked by a database trigger, and an under-18 date is stored too so it cannot be retried. /japa, /api/japa/character and the Phase 7–9 routes refuse members who have not confirmed they are adults. The japa_characters row policy also requires an adult date of birth. `age_verified_by` (self_declared) is the hook for a real ID provider later. Existing players must confirm their date of birth on next entry.
- **Server authority, Phases 2–9.** `/api/japa/vitals`, `/identity`, `/relationships`, `/social`, `/shared`, `/ventures`, `/consequences` and `/production` run the phase reducers on the server. The browser ports (`authorityMode: trc_authoritative`) only request actions. State is written through `japa_cas_phase_state` (service role, compare-and-swap on revision). A database trigger stops browser sessions from adding, changing or removing any phase key in `save_blob`.
- **Server clock and identity.** The server stamps every action with its own time (so vitals decay and cooldowns cannot be dodged), loads Phase 2 with real elapsed-time decay, and forces the member's real age into Phase 4 and 5 requests.
- **Phase 7 context** (career standing, credentials, Favor) is re-derived on the server from the now server-held Phase 3 and Phase 6 state and ignores whatever the request claims.
- **Quest rewards are claimed on the server.** `POST /api/japa/quests` takes `{ questId, kind, choiceId? }`. Amounts come only from `TRC_QUEST_CATALOGUE`, each (quest, kind) pays once (recorded under `questClaims`, protected like the phase keys), then Favor (Phase 6), career standing (Phase 3) and civic standing (Phase 8) are patched. The vendored Studio engine now calls this through `JapaQuestHostPort`; the patch is described in `japa/reports/studio-quest-reward-claim-request.md` and must be adopted upstream. Limit: the server cannot see that the quest steps really happened (walking and entering are browser-observed), so this stops duplicate and inflated payouts, not a faked claim.
- **Moderation.** Accepted in-game feedback (Phase 9 `submit_feedback`) is copied into `japa_feedback_reports`. Staff work it, and pause a member's JAPA access (1–365 days, written reason, audited), at `/admin/japa`. A paused member sees only the end date; the `/japa` page, every JAPA API route and the character row policy refuse them. Members cannot change their own suspension. There is still no in-game report-a-player flow: Studio's feedback categories are bug, world feel, accessibility and city suggestion.
- **Telemetry.** Host-shell events only (`module_loaded`, `module_load_failed`, `webgl_unsupported`, `touch_only_opened_anyway`, `module_crashed`, `module_reopened`), sent to `/api/japa/telemetry`. The server drops them unless the member switched telemetry on in Phase 9 settings (default off), allowlists names, keeps only short primitive props, and never reveals the consent state. Staff see counts at `/admin/japa`. `japa_purge_telemetry(days)` exists for retention; it is not scheduled yet.
- **Not built yet:** ID-verification provider, touch controls, scheduled telemetry purge.
