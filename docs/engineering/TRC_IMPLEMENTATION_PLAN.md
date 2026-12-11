# TRC Implementation Plan

Dependency-aware plan. Prefer foundational / financial / security over cosmetics.

## Order of work

```
auth/roles → DB/RLS parity → wallets/ledger → raffle → marketplace/wholesale
→ giveaways/box → arena ops → ads/campaigns → notifications/comms → mobile/CI polish
```

## Wave 0 — Workspace & truth (done)

1. `docs/engineering/*` durable workspace — **merged** (#257).
2. Arena queue release `#256` — **merged** on `main` (live env still owner-blocked).
3. Post-#269 docs refresh — **merged** (#270); live ledger verified through `20261286`.
4. Post-#270–#279 docs refresh — **this PR** (TQ-26).

## Wave 1 — Highest-priority remaining gaps (owner)

| Priority | Item | Why first | Dependency |
|---|---|---|---|
| P0 | Owner rotate DB password (TQ-06) | Credentials exposed in chat during TRC-13 | Owner |
| P0 | Owner set live Arena env (TQ-07) | Queue/RNG fail-closed until set; blueprint `#277` ready | Live schema verified |
| P0 | Owner set live finance worker secrets (TQ-12) | Wholesale recover Actions no-ops without secrets; blueprint `#277` ready | Owner |
| P0 | Owner provider secrets (TQ-14) | Comms + payments go-live | Owner |
| P0 | Owner store signing (TQ-25) | Play AAB / iOS IPA after `#279` shell | Owner |

## Wave 1 — Completed in merge wave (#256–#279) + TRC-13

| Item | PR / task |
|---|---|
| Arena queue assignment release | #256 |
| Engineering workspace + raffle listing filter | #257 |
| Wholesale recover Actions scheduler | #258 |
| npm audit remediation | #259 |
| Wallet/ledger integrity guards | #260 |
| Notification delivery truth | #261 |
| Raffle orphan seed schedule lock | #262 |
| Auth role + staff reset hardening | #264 |
| Box/stage prize isolation + sponsor audit | #265 |
| Arena stuck-live abandon | #266 |
| Ads inventory + inquiry review | #267 |
| Admin auth + raffle owner controls | #268 |
| Admin extras — RLS align, owner nav, P2P expire (`20261286`) | #269 |
| Live ledger verify `20261279`–`86` (already present; no new SQL) | TRC-13 done |
| Docs refresh post-#269 | #270 |
| Forbidden-role API matrix | #271 |
| Claim / raffle / P2P journey coverage | #272 |
| Giveaways ≠ paid raffle separation | #273 |
| Quiz Arena multi-question complete → requeue | #274 |
| Notifications delivery deepen | #275 |
| Affiliates / box games terminology | #276 |
| Host secrets blueprint (Arena + finance) | #277 |
| FP-TREASURY permission evidence | #278 |
| Mobile PWA + Capacitor shell polish | #279 |

## Wave 2 — Integrity deepening (mostly done; residual)

- ~~Forbidden-role API matrix tests for finance + Arena staff create~~ → #271.
- ~~Claim / raffle / P2P journey retests~~ → #272.
- ~~Treasury owner/delegated permission evidence~~ → #278 (owner still confirms live grant rows).
- Confirm `payment_mode` / provider toggles with owner (do not flip in code).
- Multi-account Quiz Arena through complete → requeue **on live host** (after TQ-07).
- New migrations start at **`20261287+`**.

## Wave 3 — Product completion (owner-gated)

- Expand member Arena queue only with explicit product approval (today: Quiz Arena only; `#274` completes multi-question path in code).
- Communications / payment provider go-live checklist (TQ-14) — communications owner steps: `docs/communications/SETUP.md`.
- Mobile signing / store artifacts (TQ-25) after `#279` shell polish.

## Loop ritual

For each task: **SELECT → INVESTIGATE → PLAN → IMPLEMENT → VERIFY → REVIEW → CORRECT → DELIVER (commit/PR) → UPDATE STATE → CONTINUE**.
