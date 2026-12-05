# Phase 8.1 Defect Matrix

**Branch:** `feature/trc-finance-phase8-1-corrective`  
**Base main:** `29e4ea13f57180a0f913c65652a558f8bb1ed2bf`  
**Live project verified:** `jjpuqygbteoqeutgvuab` (2026-12-05)  
**payment_mode:** `paused` (verified)

## Verified live findings

| Probe | Result |
|---|---|
| Phase 8 objects / RPCs | Present |
| `has_column_privilege(authenticated, seed_cipher, SELECT)` | **true** (column revoke ineffective) |
| Draws missing `sales_close_at`/`draw_at` | **7/7** |
| Open draws with null schedule | **7** |
| `trc_raffle_freeze_draw` checks `draw_at` | **false** |
| Raffle / P2P cron jobs | **none** (only coin-subscription sweep) |

## Defects

| ID | Severity | Location | Consequence | Correction | Test |
|---|---|---|---|---|---|
| A1 | P0 | `RaffleClient.tsx` | `Date.now()` key → double-click = two purchases | Stable key per intended buy; disable button; retry same key | Rapid click / retry / qty change |
| A2 | P0 | `seed_cipher` on public draws | Authenticated can read raw seed before reveal | Private schema seed table; strip public column | Role SELECT denied |
| A2b | P0 | `publish` at freeze time | Commit not pre-sale | Generate+commit at instance create; immutable after open | Buy requires commit |
| A3 | P1 | SQL vs TS sample limit | `(2^64-1)` vs `2^64`; overlapping counters | Align v2 algorithm + domain separation | Power-of-two pools |
| A4 | P0 | `freeze_draw` / buy | Freeze at sales close; null schedules purchasable | Require `draw_at<=now()`; reject null schedule | Timing matrix |
| A5 | P0 | settle path | Mostly atomic; strengthen timing + seed privacy | Single txn settle using private seed | Fail mid-payout rolls back |
| B1 | P0 | `trc_p2p_create_order` | `greatest(0, qty-x)` over-reserve | Reject insufficient capacity under lock | Concurrent oversell |
| B2 | P1 | create_order | Payment method not validated vs offer | DB reject invalid method | Invalid method |
| B3 | P1 | upsert_offer | Client can set `admin_paused` away | Whitelist trader statuses | Admin pause sticky |
| B4 | P0 | `trc_p2p_expire_order` | Expires `proof_submitted` | Only created/payment_pending | Proof not auto-expired |
| B5 | P1 | capacity restore | Risk of double restore | Idempotent restore flag/txn | Repeat expire |
| C1–C4 | P0 | scheduling | Generator/expire/draw never cron'd | Install pg_cron + private workers | Job exists + runs |
| D1–D3 | P1 | KYC review UI | Path/URL display, not signed private view | Signed URL API owner-only | Role access |
| E1–E2 | P1 | high-value transfer | Limit/idempotency gaps | Enforce limits + same-actor replay | Bypass attempts |
| F1–F5 | P1 | wholesale | Ref binding / ambiguous checkout | Harden settle + create RPC | Wrong ref / duplicate |

## Legacy draw treatment

Existing seven template-like draws have **null** `sales_close_at`/`draw_at` and **no tickets/seed**. Safe treatment: mark `cancelled_refunded` (or close to non-purchasable) and generate proper weekly instances via hardened generator. Documented in Phase 8.1 report.
