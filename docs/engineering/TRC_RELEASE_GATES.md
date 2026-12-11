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

Docs-only PRs may skip CI via `paths-ignore` — still require human skim for accuracy.

## Gate C — Database

- [ ] New migrations are ordered, idempotent where intended, and replayable from baseline
- [ ] Do **not** apply unverified migrations to production from this agent
- [ ] If live already has a migration ahead of `main`, sync app code via PR before enabling related env flags

## Gate D — Finance / payments

- [ ] No live charge/refund/settle executed by agent
- [ ] Webhook signature verification unchanged or covered by tests
- [ ] `payment_mode` / provider toggles changed only by owner process
- [ ] Wholesale recover / raffle workers authorized (`TRC_FINANCE_WORKER_SECRET` or owner session)

## Gate E — Arena

- [ ] Fail-closed without `TRC_ARENA_RNG_SALT` for competitive dice
- [ ] Persistent store only when `TRC_ARENA_DB_ENABLED=1` and schema present
- [ ] Prize badge only via reconciled funding (`canAdvertisePrizePool`)
- [ ] Queue assignment release verified (PR #256 path) before declaring queue complete

## Gate F — Production promote (owner)

- [ ] Password rotation complete if credentials were exposed
- [ ] Host env secrets set
- [ ] Deploy matches migrated schema
- [ ] Smoke: auth, claim, raffle list, marketplace read, Arena lobby storage behavior
