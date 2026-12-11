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
- [ ] Repo `main` is through `20261286`; next free migration id is **`20261287+`**
- [x] Live apply of `20261279`–`86` **verified** on live ledger (TRC-13; session-pooler spot-checks; no new SQL)
- [ ] Owner rotates DB password after credentials were exposed in chat

## Gate D — Finance / payments

- [ ] No live charge/refund/settle executed by agent
- [ ] Webhook signature verification unchanged or covered by tests
- [ ] `payment_mode` / provider toggles changed only by owner process
- [ ] Wholesale recover / raffle workers authorized (`TRC_FINANCE_WORKER_SECRET` or owner session)

## Gate E — Arena

- [ ] Fail-closed without `TRC_ARENA_RNG_SALT` for competitive dice
- [ ] Persistent store only when `TRC_ARENA_DB_ENABLED=1` and schema present
- [ ] Prize badge only via reconciled funding (`canAdvertisePrizePool`)
- [ ] Queue assignment release (#256) + stuck-live abandon (#266) + Quiz complete→requeue (#274) + rehearsal multi-account (#288) on `main` before declaring queue production-ready — still requires live Render env (`TRC_ARENA_DB_ENABLED` + `TRC_ARENA_RNG_SALT`; #277 blueprint / #284 deploy docs)

## Gate F — Production promote (owner)

- [ ] Password rotation complete (credentials were exposed in chat for TRC-13)
- [ ] Render first boot per `RENDER_DEPLOY.md` / `PLATFORM_STATUS.md` (`NEXT_PUBLIC_*` + health smoke)
- [ ] Host env secrets set per `.github/host-secrets.blueprint.yml` (`TRC_ARENA_*`, `TRC_FINANCE_WORKER_SECRET`, `TRC_LIVE_BRIDGE_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`) — blueprint `#277` (+ LIVE bridge placeholders); live values still pending
- [ ] Actions secrets `TRC_APP_URL` + `TRC_FINANCE_WORKER_SECRET` set for wholesale recover cron
- [ ] Provider secrets (comms + payments) configured for go-live — communications owner checklist: `docs/communications/SETUP.md` (Meta WA, Termii/AT, Resend+Svix, VAPID, Vault worker_url / pg_cron)
- [ ] Store signing + release artifacts (Android Play AAB / iOS IPA) after `#279` shell polish
- [x] Schema matches repo through `20261286` (TRC-13 verified; no new SQL needed)
- [ ] Smoke: auth, claim, raffle list, marketplace read, Arena lobby storage behavior
