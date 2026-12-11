# TRC Release Gates

A change is **not** merge-ready until the applicable gates pass. Never claim production success without direct evidence.

## Gate A — Local / agent

- [ ] `npm run lint` (`tsc --noEmit`) exit 0
- [ ] `npm test` exit 0
- [ ] No secrets in diff (`NEXT_PUBLIC_*` placeholders only; no service role / provider keys)
- [ ] Product rules preserved (raffle amounts, wallet buckets, affiliates/box terminology)

## Gate B — CI (`trc-pr-validation.yml`)

- [ ] Clean install, tests, typecheck, production build
- [ ] Disposable Postgres media harness
- [ ] Disposable Postgres campaign harness
- [ ] Disposable Postgres communications harness
- [ ] Fresh database replay + Phase0/Arena/raffle/p2p harnesses

Docs-only PRs may skip CI via `paths-ignore` — still require human skim for accuracy. Project preference: auto-merge when CI is fully green.

## Gate C — Database

- [ ] New migrations are ordered, idempotent where intended, and replayable from baseline
- [ ] Do **not** apply unverified migrations to production from this agent
- [ ] Repo `main` is through `20261285`; live apply of `20261279`–`85` is **owner-pending** (rotated credentials) — never claim applied without evidence
- [ ] If open PR adds `20261286` (#269), wait for merge before planning that live apply

## Gate D — Finance / payments

- [ ] No live charge/refund/settle executed by agent
- [ ] Webhook signature verification unchanged or covered by tests
- [ ] `payment_mode` / provider toggles changed only by owner process
- [ ] Wholesale recover / raffle workers authorized (`TRC_FINANCE_WORKER_SECRET` or owner session)

## Gate E — Arena

- [ ] Fail-closed without `TRC_ARENA_RNG_SALT` for competitive dice
- [ ] Persistent store only when `TRC_ARENA_DB_ENABLED=1` and schema present
- [ ] Prize badge only via reconciled funding (`canAdvertisePrizePool`)
- [ ] Queue assignment release (#256) + stuck-live abandon (#266) on `main` before declaring queue production-ready — still requires live env

## Gate F — Production promote (owner)

- [ ] Password rotation complete if credentials were exposed
- [ ] Host env secrets set (`TRC_ARENA_*`, `TRC_FINANCE_WORKER_SECRET`, provider keys)
- [ ] Deploy matches migrated schema (`20261279`–`85` applied with evidence)
- [ ] Smoke: auth, claim, raffle list, marketplace read, Arena lobby storage behavior
