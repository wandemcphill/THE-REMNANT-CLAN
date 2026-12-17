# TRC Connections + Blueprint: final implementation report

Branch: `feat/trc-connections`. The feature ships **OFF** (`TRC_CONNECTIONS_ENABLED=0`). Nothing was deployed, no
production data was touched, and no existing wallet/ledger row was altered.

Companion docs: [API](./API.md) · [Schema](./SCHEMA.md) · [Env and deployment](./ENV_AND_DEPLOYMENT.md)

## How it was built

The Gemini ZIP supplied types, pure engines and screens. The pure engines (eligibility, compatibility, criteria,
Blueprint scoring, age/geo) were ported. The ZIP's ~400 KB of screen code was **not** ported literally: the frontend was
rewritten compactly against the real server API using TRC design tokens and the shared `PageFrame` shell. Treat the
UI as functionally complete but visually unreviewed by a designer.

Architecture, all under `src/lib/connections/`:

- `store.ts` (interface), `memory-store.ts` (tests), `supabase-store.ts` (service role). Every `connections_*` table is deny-all RLS.
- `services/*`: framework-free business logic receiving a `Deps` bag (`store, notifier, media, images, didit, challenges, stickers, now, flags`). No service imports Supabase, `fetch` or `process.env`.
- `api/router.ts`: one router, one authorisation point. `runtime.ts` wires real dependencies. Next routes are thin.
- Reuses: TRC session/RBAC, the TRC Coin ledger RPC, Direct Messages, notifications, `trc_challenges`, the emoji/sticker picker, the finance worker secret.

## Status by requirement

### A. Fully implemented and tested (automated, in-process against the memory store)

| Requirement | Evidence |
|---|---|
| Server-side 18+ at activation; DOB private, locked, never echoed | `access-privacy.test.ts` |
| Four visibility modes, per pillar; hidden/blocked indistinguishable from missing (404) | `access-privacy.test.ts` |
| Eligibility pipeline order; dealbreakers both directions before ranking; paid boost reorders only eligible members | `access-privacy.test.ts`, `payments-admin.test.ts`, `questionnaire-geo-scale.test.ts` |
| Love / Friends / Nikah pillars, intentions, discovery filters, advanced filters behind entitlement | `access-privacy.test.ts` |
| Likes, passes, saves, mutual-like match (one per pair), unmatch, block cascade | `access-privacy.test.ts` |
| Requests (create/publish/interest/decide/reopen/withdraw/expiry), Activities + RSVP, rate limits | `requests-introductions.test.ts` |
| Introductions with double consent, cooldown, revoke, no pre-consent identity leak | `requests-introductions.test.ts` |
| Nikah with Wali: invite/accept/decline/revoke, scopes, audited views, no acting on member's behalf | `wali-chat.test.ts` |
| Chat bridge: match is the single authorisation, media/picture/video swaps refused, emoji/stickers, suggested openers/replies/questions from *disclosed* data only | `wali-chat.test.ts` |
| Per-chat WhatsApp: OFF by default, owner-enabled, either side may request, closed on unmatch/block, number never exposed | `wali-chat.test.ts` |
| In-chat quiz/game challenge: propose → accept → both redirected to the platform game, decline/cancel, single open challenge per chat, 24 h expiry | `wali-chat.test.ts` |
| Server-side photo variants (display/blurred/silhouette), originals private + signed URLs, grants (single/selected/album), revoke on unmatch/block, silhouette not derived from member pixels | `media-verification.test.ts` |
| Intro video: 30 s cap, single, `card.introVideo`, blurred poster gating | `media-verification.test.ts` |
| Didit webhook: HMAC, timestamp tolerance, replay/idempotency, 401/503 behaviour; manual review needs reviewer + reason; never fakes success | `media-verification.test.ts` |
| Coin purchases via the existing ledger shape: idempotent, no mint, refund, entitlement expiry, purchases flag | `payments-admin.test.ts` |
| Admin console: staff-only (403 otherwise), moderation, reports, suspend/reinstate with reason, audit rows, aggregate-only overview | `payments-admin.test.ts` |
| Blueprint: must-have hard exclusion, undisclosed is never a match, mandatory filters before scoring, live revalidation on read, plan limits | `blueprint-watch.test.ts` |
| Blueprint Watch: silent baseline, single alert per `(blueprint, candidate, material version)`, non-material edits ignored, re-entry, cooldown, quiet hours, daily/weekly digest with re-validation, paused/off, entitlement lapse | `blueprint-watch.test.ts` |
| Job queue: coalescing, debounce, exponential backoff, dead-letter, alert retry without duplicates, reconciliation catches a missed event, concurrent workers | `blueprint-watch.test.ts` |
| Questionnaire: idempotent seeding that preserves admin edits, per-type validation, dealbreaker capability, atomic bad-payload rejection | `questionnaire-geo-scale.test.ts` |
| Location hierarchy, coarse cells only, radius search, distance sort, travel mode entitlement | `questionnaire-geo-scale.test.ts` |
| Scale smoke: bounded page from a 2,000-member pool; Watch event evaluates only relevant Blueprints | `questionnaire-geo-scale.test.ts` |

### B. Implemented but awaiting credentials

- **Didit verification** (`DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID`, `DIDIT_WEBHOOK_SECRET`). The code path, signature checks and idempotency are tested with a fake provider. Until credentials exist, `verification/start` answers 503 and members use manual review.
- **Private Storage bucket** (`connections-private`) must be created. Tests use an in-memory blob store.
- **Sweep worker secrets** (`TRC_APP_URL`, `TRC_FINANCE_WORKER_SECRET` as GitHub secrets). Until set, scheduled runs skip cleanly.
- **Purchases** stay off until finance sets `TRC_CONNECTIONS_PURCHASES=1`.

### C. Implemented but awaiting external provider approval / confirmation

- The Didit webhook **header names (`x-signature-v2`, `x-signature`, `x-timestamp`) and the canonical-JSON signing rule were written from public documentation and have not been verified against a live Didit account**. Run a sandbox verification before launch.

### D. Not yet completed or known limits (stated plainly)

1. **Migrations and the SQL assertion script have never been run against a database.** Docker/Postgres were not available. The service layer enforces and tests the same rules in memory, but DB triggers, RLS, `trc_connections_post`, `connections_claim_jobs` and the ledger RPC integration are **unproven until `scripts/db/connections-migration.test.mjs` runs in CI or on staging**. This is the single largest risk. Treat the first staging replay as a required gate.
2. **No server-side face blur for video.** Videos expose only a blurred poster (and only until the viewer is granted or the owner chose normal photo mode). Photos get real server-side blur/silhouette.
3. **Photo-blur mode is not gated on verification server-side.**
4. **Recurring subscriptions** are a boundary only; products are one-off coin purchases. Fiat values are display-only.
5. **Groups** is a reference column (`group_ref`) plus an own RSVP list, per your decision. There is no group or chat engine.
6. **Screenshots cannot be prevented.** Server-side gating limits what is *sent*, not what a recipient can capture.
7. The **nav link shows even when the flag is off**; the page then shows a "not open yet" message.
8. **Frontend is not covered by automated UI tests or visually reviewed** (no browser run was done).
9. Quiet hours use a simple timezone rule (Nigeria = UTC+1, every other country UTC); there is no per-member timezone yet.
10. Face-detection is not used anywhere; no ethnicity, religion or physical trait is ever inferred from images.

## Constraints honoured

No second account/auth/password system, wallet, ledger, DM or group system. No minting. No direct balance writes. No Didit or
payment secrets in code or client bundles. No existing production env var replaced. Paid status never bypasses mandatory
filters, privacy, blocks, age or intentions (tested). Face blur is never a CSS-only effect. Migrations are additive.

## Verification results

Run on Windows, Node via `npx`, 2026-12-17, branch `feat/trc-connections`.

| Check | Command | Result |
|---|---|---|
| Type-check (whole repo) | `npm run lint` (`tsc --noEmit`) | **Pass, exit 0** (after clearing a stale generated `.next/dev` cache that predated the new routes; see note) |
| Scoped type-check | `tsc -p tsconfig.connections.json` | Pass, exit 0 |
| Connections tests | `vitest run src/lib/connections` | **7 files, 130 tests, all pass** |
| Full unit suite (incl. DM, wallet, ledger, arena, finance regression) | `npx vitest run` | **216 of 219 files pass; 1,477 tests, 0 failed.** 3 files report "no test suite" (see note) |
| Production build | `npm run build` (`next build --webpack`) | **Compiled successfully**; all `/connections/*`, `/admin/connections` and `/api/connections/*` routes are in the route table |
| SQL migration replay + `connections-migration.test.mjs` | not run | **Not run: no Docker/Postgres here** (see D.1) |
| Secret / PII scan | pattern scan of logs and Connections source, docs, env, render, migrations | No keys, tokens, DOBs or phone numbers found. Only `console.error` of error messages (no payloads). One dummy `whsec_test_secret` in a test |

Notes:

- The three non-passing "files" are `src/games/trc-arena-chase/game/chaseController.test.ts`, `.../dataContracts.test.ts` and `src/games/trc-danfo/tests/core.test.ts`. They are `node:test` files in game directories that are untracked in this working tree and unrelated to Connections. Their own `node:test` output shows all of their tests passing (5 + 4 + 16); Vitest simply finds no Vitest suite in them. I did not modify them.
- `tsc` initially failed only on two lines in generated `.next/types/validator.ts`, because a stale `.next/dev/types` (generated by an earlier `next dev`, before `/connections` existed) disagreed with `.next/types`. No source file had an error. After renaming the stale dev cache (it is gitignored and regenerated by `next dev`) the check passes. Expect the same hiccup on any machine with an old `.next/dev`.
- A `next build` was already running in the same directory from another terminal when I started; I waited for it to exit, then ran my own build.
- The scale test is an in-memory smoke test (2,000 members, a bounded page in well under the 3 s limit). It is **not** a Postgres load test; the 10k to 50k target remains unmeasured and must be checked on staging with real indexes.
- Frontend behaviour was verified by compiling and type-checking and by exercising the same API the UI calls. It was not driven in a browser.

## Recommended launch gate

1. Run the migrations and `scripts/db/connections-migration.test.mjs` on staging (D.1).
2. Create the private bucket, set Didit sandbox credentials, run one real verification (C).
3. Click through each pillar with two staging accounts, including a blocked pair, a Wali and an in-chat challenge.
4. Load-test discovery and the worker against a seeded staging database.
5. Only then set `TRC_CONNECTIONS_ENABLED=1`; purchases last.