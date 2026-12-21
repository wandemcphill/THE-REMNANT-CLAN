# Communications hub setup

The code can queue messages, claim them, and call a provider. A queued row is not a sent message. Provider acceptance is not delivery. Delivery and read states come only from a verified provider callback.

Do not apply these migrations to production from this task. Do not commit real secrets. Agents must not call live provider APIs or write live Vault/env values.

**Wave 3 / FP-COMMS / TQ-14:** owner go-live checklist is below. Engineering pointers: `docs/engineering/TRC_FEATURE_PARITY.md` (FP-COMMS), `docs/engineering/TRC_RELEASE_GATES.md` (Gate F), `docs/engineering/TRC_TASK_QUEUE.md` (TQ-14). Host placeholders also live in `.github/host-secrets.blueprint.yml` and `.env.example`.

## Current rollout decision: email first

TRC and Fliptrybe are separate brands. Do not use Fliptrybe's approved SMS sender ID for TRC. Resend is the primary external notification channel; keep SMS provider variables empty and communications test mode enabled until the Resend accept → signed webhook test passes.

Raffle settlement already creates an in-app result for every ticket holder. Email results are queued only when the member has a saved email address and explicitly opts in to **Competition and raffle updates → Email** under /notifications. LIVE alerts and sponsor marketing are separate preferences; sponsor marketing must remain separately opted in.

Raffle outcomes are currently wired to the external communications outbox. Wallet, Ajo/Isusu and Trader events must be individually connected before claiming those products send transactional emails.

Phone verification OTP still uses SMS. This email-first rollout does not convert phone OTP to email; phone-number verification remains unavailable until TRC has its own approved SMS route or an email-OTP flow is implemented.

## Owner go-live checklist (Wave 3 / FP-COMMS)

Complete in order. Leave test mode on until every channel you intend to use has a verified accept → webhook path on allowlisted ids only. Do not flip production audience fanout until the safeguards form, rate card, and daily budget are set.

### A. Prerequisites (shared)

- [ ] Communications migrations `20261230`–`20261239` are present on the hosted database (apply only via the normal reviewed Supabase process — not from an agent session).
- [ ] Host has `SUPABASE_SERVICE_ROLE_KEY` (webhooks and the worker use the service role).
- [ ] Deployed app origin is known (no trailing slash required), e.g. `https://theremnantclan.com`.
- [ ] Generate worker secret once: `openssl rand -hex 32`. Set the **same** value as host env `TRC_COMM_WORKER_SECRET` **and** Vault name `trc_comm_worker_secret` (see §E). Optional alias `TRC_COMM_DISPATCH_SECRET` is also accepted by the worker route; prefer one name and keep them identical if both are set.
- [ ] OTP pepper set: `TRC_OTP_PEPPER` (`openssl rand -hex 32`). Required before phone verification SMS can store an HMAC.
- [ ] Link allowlist: `TRC_ALLOWED_LINK_HOSTS=theremnantclan.com,www.theremnantclan.com` (comma-separated; used by email HTML link sanitiser).

### B. Meta WhatsApp Cloud API

- [ ] Meta Business / WhatsApp Cloud app created; phone number id known.
- [ ] Host env: `META_WHATSAPP_TOKEN`, `META_WHATSAPP_PHONE_NUMBER_ID`, `META_WEBHOOK_VERIFY_TOKEN`, `META_APP_SECRET`.
- [ ] Optional: `META_GRAPH_API_VERSION` — unset defaults to **`v27.0`** in code (`src/lib/communications/whatsapp-cloud.ts`). Pin only if Meta requires a different version.
- [ ] Webhook callback URL: `https://<your-app>/api/communications/webhooks/meta`.
- [ ] Verify token in Meta dashboard matches `META_WEBHOOK_VERIFY_TOKEN` (GET challenge).
- [ ] App secret matches `META_APP_SECRET` (`X-Hub-Signature-256` on POST).
- [ ] Subscribe to **messages** and **message statuses** (delivery / read / failed).
- [ ] Every template name in § Approved templates is submitted and **approved** in Meta with body parameters in the documented order. Unknown names are rejected before Graph is called.
- [ ] Smoke (allowlist only, test mode on): enqueue one WhatsApp template → worker → row `sent` with provider message id → status webhook advances to `delivered` / `read` or `failed`.
- [ ] Inbound STOP: send `STOP` from a verified number → WhatsApp channel opt-out only (not SMS).

### C. SMS — Termii **or** Africa's Talking

Pick one primary provider via `TRC_SMS_PROVIDER` (`termii` default, or `africastalking`).

**Shared host env**

- [ ] `TRC_SMS_PROVIDER=termii` or `africastalking`
- [ ] `TRC_SMS_API_KEY`, `TRC_SMS_SENDER_ID` (required for either adapter)
- [ ] If using Termii, `TRC_TERMII_BASE_URL` is the exact account-specific HTTPS Base URL shown under Termii Dashboard → Settings → API token (do not guess the region URL).

**Termii**

- [ ] Sender ID `TRC` is approved/active in the Termii account and `TRC_SMS_SENDER_ID=TRC`.
- [ ] `TRC_TERMII_WEBHOOK_SECRET` matches the Termii dashboard webhook signing secret.
- [ ] Delivery / inbound webhook URL: `https://<your-app>/api/communications/webhooks/termii`.
- [ ] Signature header `X-Termii-Signature` is HMAC-SHA512 of the raw body (implemented in `provider-guards.mjs`).
- [ ] Confirm OTP / non-marketing sends use Termii channel `dnd`; sponsor marketing uses `generic`.

**Africa's Talking**

- [ ] `TRC_AT_USERNAME` set (adapter stays unconfigured without both API key and username).
- [ ] `TRC_AT_WEBHOOK_SECRET` — path segment secret (AT does not sign callbacks).
- [ ] Incoming-message and delivery callbacks: `https://<your-app>/api/communications/webhooks/africastalking/<TRC_AT_WEBHOOK_SECRET>`.
- [ ] Acceptance rule understood: HTTP 201 plus recipient status `100` / `101` / `102` only.

**SMS smoke**

- [ ] Allowlist OTP or transactional SMS → `sent` with provider message id → delivery webhook updates row.
- [ ] Inbound STOP → SMS channel opt-out only (not WhatsApp).

### D. Resend + Svix (email)

- [ ] Host env: `RESEND_API_KEY`, `TRC_FROM_EMAIL` (verified domain/from in Resend; code falls back to `The Remnant Clan <live@theremnantclan.com>` only if `TRC_FROM_EMAIL` is empty — still configure a verified from for production).
- [ ] Resend webhook endpoint: `https://<your-app>/api/communications/webhooks/resend`.
- [ ] Copy the Svix signing secret into `RESEND_WEBHOOK_SECRET` (usually `whsec_…`). Headers used: `svix-id`, `svix-timestamp`, `svix-signature`.
- [ ] Subscribe at least to `email.delivered`, `email.bounced`, `email.complained`.
- [ ] Smoke: allowlist email → `sent` with Resend id → `email.delivered` marks `delivered`; bounce/complaint marks permanent `failed` (complaint also opts out email).

### E. VAPID browser push

- [ ] Generate a VAPID key pair once (e.g. `npx web-push generate-vapid-keys`). Do not commit private keys.
- [ ] Host env (server): `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_KEY`, `WEB_PUSH_VAPID_SUBJECT` (e.g. `mailto:live@theremnantclan.com`).
- [ ] Host env (browser): `NEXT_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY` — **identical** public key to `WEB_PUSH_VAPID_PUBLIC_KEY`. Redeploy after setting so the client bundle picks it up.
- [ ] Member can subscribe from Communication Preferences; row lands in `trc_push_subscriptions`.
- [ ] Smoke: allowlist push → worker 2xx acceptance (`sent`). Gone endpoints (404/410) disable the subscription.

### F. Hosted Vault `worker_url` + `pg_cron` / `pg_net`

Reminders enqueue without providers. Dispatch only POSTs the app when URL + Vault secret + `pg_net` are present.

- [ ] Confirm extensions: `pg_cron` and `pg_net` installed on the hosted project. If a migration notice said an extension was unavailable, enable it in the Supabase dashboard, then run `select public.trc_comm_install_scheduler();` as an authorised role.
- [ ] Jobs exist and are active:

```sql
select jobid, jobname, schedule, active
from cron.job
where jobname in ('trc-comm-reminders', 'trc-comm-dispatch');
```

  Expected: `trc-comm-reminders` every five minutes; `trc-comm-dispatch` every minute.

- [ ] In Admin → Communications Hub → safeguards, set **worker URL** to `https://<your-app>/api/communications/worker` and save (also asks the scheduler to register jobs).
- [ ] Store the worker secret in Vault (same value as host `TRC_COMM_WORKER_SECRET`):

```sql
select vault.create_secret('<TRC_COMM_WORKER_SECRET>', 'trc_comm_worker_secret');
```

  If the secret already exists, update via Vault UI / `vault.update_secret` — do not leave a mismatched name or value.

- [ ] Confirm dispatch tick can read the secret (no empty `decrypted_secret` for `trc_comm_worker_secret`).
- [ ] Observe one successful worker hit: host logs / Hub show claims; without credentials the worker still runs but provider calls fail closed and mark permanent configuration errors.

### G. Safeguards before paid / broad fanout

- [ ] `trc_comm_rate_card` rows for every paid channel/category you will use (or provider-returned cost). There is no built-in naira price.
- [ ] `daily_budget_minor` > 0 for paid channels (`0` blocks paid sends).
- [ ] `test_allowlist` contains administrator user ids used for dry runs.
- [ ] Dry run exercised in Hub; allowlist send verified per channel above.
- [ ] Only then turn **test mode off**. Audience fanout stays refused while test mode is on.

### H. Residual live-only checks (cannot be CI)

- [ ] Meta template approval + real Graph accept → status callbacks.
- [ ] Termii or AT real-number delivery + STOP.
- [ ] Resend + Svix delivered / bounce / complaint.
- [ ] Real browser Web Push endpoint.
- [ ] End-to-end `pg_cron` → `pg_net` → `/api/communications/worker` with Vault secret.
- [ ] Hub overview shows live failure rows after a real provider reject.

## Notification sounds

- The app plays a short, locally generated chime for new member-facing inbox notifications and incoming direct messages while the app is open in the foreground. Members can mute it or test it under `/notifications`.
- Sponsor/advertising and digest notifications are kept silent by the in-app sound listener.
- Background Web Push asks the operating system to use its normal notification sound (`silent: false`). Browsers and the installed PWA do not expose a portable option for choosing an arbitrary custom sound file.
- A custom sound for Android push while the app is backgrounded or closed requires a native Firebase Cloud Messaging setup and an Android notification channel configured with the sound. The Capacitor project does not currently have that FCM project configuration. Capacitor notification channels and their sound behaviour are documented in the [Capacitor Push Notifications guide](https://capacitorjs.com/docs/v8/apis/push-notifications).

## What the code does without provider accounts

- Category and channel consent defaults to off. Legacy `member_audience_crm.opt_in_*` values do not authorise a send. Preference changes go through `trc_comm_set_preference` and write `trc_comm_consent_events`.
- Profile completion still stores age and contact details and can award the existing loyalty and raffle bonus. That save does not create consent.
- Phone verification stores an HMAC only after the SMS provider accepts the code. `phone_verified_at` is set only after the member confirms that code. Ordinary clients cannot read challenge rows.
- The worker claims due rows with `FOR UPDATE SKIP LOCKED`, rechecks consent, and enforces quiet hours, the daily budget, and the per-member frequency cap.
- Test mode defaults to on. While it is on, real audience fanout does not create deliverable rows. Dry run inserts nothing. Test delivery inserts rows only for `trc_comm_settings.test_allowlist` and marks them `is_test`.
- In-app dispatch writes `trc_notifications` and does not mark the outbox accepted until that insert commits.
- Affiliate LIVE transitions, competition status changes, and raffle settlement enqueue the matching template for the eligible audience. Going offline cancels unsent affiliate LIVE alerts. A save while already live does not send another alert.
- Voting-close and session reminders are created by `trc_comm_enqueue_due_reminders()`.
- Inbound STOP handling is implemented for Meta, Termii, and Africa's Talking. A bad signature or secret is rejected. WhatsApp STOP changes WhatsApp only. SMS STOP changes SMS only.

## What still needs human setup

Provider accounts are still required before WhatsApp, SMS, email, or push can leave TRC. The migration enables `pg_cron` and `pg_net` when the database allows those extensions, then registers the jobs. Use the owner checklist above; summary:

- Meta template approval for every name in the template registry.
- WhatsApp, Termii or Africa's Talking, Resend, and VAPID credentials on the host (see `.env.example` / host-secrets blueprint).
- Webhook URLs and signature secrets in each provider dashboard.
- The worker URL in Communications Hub safeguards, plus Vault secret `trc_comm_worker_secret`, before the dispatch job can call the app.
- An administrator turning test mode off, and entering a rate card plus daily budget, before a paid channel is eligible. Those controls are on the Communications Hub safeguards form. Test mode defaults to on.
- Allowlist user ids for safe test delivery.

Reminders run from `pg_cron` after the migration enables it. Dispatch runs every minute only after the worker URL and Vault secret are present. Without those two values the dispatch job is registered and makes no provider call.

## Migrations

Apply, in order, with the normal Supabase migration process after review:

- `20261230_trc_communications_preferences.sql`
- `20261231_trc_communications_outbox.sql`
- `20261232_trc_push_subscriptions.sql`
- `20261233_trc_comm_event_fanout.sql`
- `20261234_trc_comm_event_triggers.sql`
- `20261235_trc_comm_consent_authority.sql`
- `20261236_trc_comm_phone_otp.sql`
- `20261237_trc_comm_dispatch_safety.sql`
- `20261238_trc_comm_events_inbox.sql`
- `20261239_trc_comm_scheduler.sql`

`20261239` runs `create extension if not exists` for `pg_cron` and `pg_net`. If the server does not provide an extension, the migration records a notice and continues. When `pg_cron` installs, it registers `trc-comm-reminders` every five minutes and `trc-comm-dispatch` every minute. The dispatch tick calls the app only when `pg_net`, `worker_url`, and Vault secret `trc_comm_worker_secret` are all present.

## Environment variables

Placeholders only — mirror also in `.env.example` and `.github/host-secrets.blueprint.yml`. Never commit live values.

```
META_GRAPH_API_VERSION=v27.0
META_WHATSAPP_TOKEN=
META_WHATSAPP_PHONE_NUMBER_ID=
META_WEBHOOK_VERIFY_TOKEN=
META_APP_SECRET=
TRC_SMS_PROVIDER=termii
TRC_SMS_API_KEY=
TRC_SMS_SENDER_ID=
TRC_TERMII_BASE_URL=
TRC_AT_USERNAME=
TRC_AT_WEBHOOK_SECRET=
TRC_TERMII_WEBHOOK_SECRET=
RESEND_API_KEY=
RESEND_WEBHOOK_SECRET=
TRC_FROM_EMAIL=
TRC_OTP_PEPPER=
TRC_COMM_WORKER_SECRET=
TRC_ALLOWED_LINK_HOSTS=theremnantclan.com,www.theremnantclan.com
WEB_PUSH_VAPID_PUBLIC_KEY=
WEB_PUSH_VAPID_PRIVATE_KEY=
WEB_PUSH_VAPID_SUBJECT=mailto:live@theremnantclan.com
NEXT_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY=
SUPABASE_SERVICE_ROLE_KEY=
```

`META_GRAPH_API_VERSION` defaults to **`v27.0`** when unset (`DEFAULT_GRAPH_VERSION` in `whatsapp-cloud.ts`). `v21.0` is not the default. An explicit `v25.0` still works if you pin it.

`TRC_SMS_PROVIDER` is `termii` or `africastalking`. For Termii, `TRC_TERMII_BASE_URL` must be copied from that account's dashboard and is used for API routing. Termii sends JSON with `api_key`, `to`, `from`, `sms`, `type`, and `channel`. OTP and non-marketing messages use `dnd`. Sponsor marketing uses `generic`. Africa's Talking is not configured unless both `TRC_SMS_API_KEY` and `TRC_AT_USERNAME` are set. That adapter posts `application/x-www-form-urlencoded` with `username`, `to`, `message`, and `from`, and treats HTTP 201 plus recipient status 100, 101, or 102 as acceptance only.

`NEXT_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY` is the same public key as `WEB_PUSH_VAPID_PUBLIC_KEY`. The private key stays on the server.

`TRC_COMM_WORKER_SECRET` must match Vault `trc_comm_worker_secret` and the `x-trc-comm-secret` header sent by `trc_comm_dispatch_tick()`. Optional `TRC_COMM_DISPATCH_SECRET` is an alternate accepted by the HTTP worker only; keep unused unless you intentionally dual-name the same value.

There is no built-in naira price. Paid sends wait for a row in `trc_comm_rate_card` or a cost returned by the provider. `daily_budget_minor` of 0 blocks paid channels.

## Webhooks

- Meta: `https://<your-app>/api/communications/webhooks/meta`. Verify token `META_WEBHOOK_VERIFY_TOKEN`. App secret `META_APP_SECRET`. Subscribe to messages and statuses.
- Termii: `https://<your-app>/api/communications/webhooks/termii`. The dashboard secret must match `TRC_TERMII_WEBHOOK_SECRET`. The route checks `X-Termii-Signature` as HMAC-SHA512.
- Africa's Talking does not sign callbacks. Set the incoming-message and delivery callback to `https://<your-app>/api/communications/webhooks/africastalking/<TRC_AT_WEBHOOK_SECRET>`.
- Resend: `https://<your-app>/api/communications/webhooks/resend` with the Svix signing secret in `RESEND_WEBHOOK_SECRET`.

## Scheduler

On the hosted database, after the migration:

1. Confirm `pg_cron` and `pg_net` installed. If a notice said an extension was unavailable, enable it in the Supabase extension list and run `select public.trc_comm_install_scheduler();`.
2. In Communications Hub safeguards, set the worker URL to `https://<your-app>/api/communications/worker` and save. That save also asks the scheduler to register its jobs.
3. Store the same value as `TRC_COMM_WORKER_SECRET` in Vault:

```sql
select vault.create_secret('<TRC_COMM_WORKER_SECRET>', 'trc_comm_worker_secret');
```

Inspect (same pattern as finance jobs in `docs/finance/SCHEDULED_JOBS.md`):

```sql
select jobid, jobname, schedule, active from cron.job where jobname like 'trc-comm-%';
select * from cron.job_run_details where jobid in (
  select jobid from cron.job where jobname like 'trc-comm-%'
) order by start_time desc limit 20;
```

The reminder job queues voting, raffle, and session reminders without calling a provider. The dispatch job sends only after the URL and Vault secret exist, and only for rows that pass consent, quiet hours, budget, and frequency checks. A provider call still fails closed when that provider's credentials are absent.

## Approved templates

WhatsApp template names, with body parameters in this order:

- `trc_competition_published`: title, url
- `trc_voting_open`: title, url
- `trc_voting_closing`: title, url
- `trc_voting_closed`: title, url
- `trc_round_results`: title, url
- `trc_next_round`: title, url
- `trc_raffle_open`: title, url
- `trc_raffle_closing`: title, url
- `trc_raffle_closed`: title, url
- `trc_raffle_winner`: title, rank, payout, url
- `trc_raffle_result`: title, outcome, url
- `trc_host_live`: title, url
- `trc_affiliate_live`: title, url
- `trc_session_reminder`: title, url
- `trc_sponsor_offer`: title, url

Sponsor templates are marketing templates. Unknown names are rejected before the provider is called.

## Safe local test

Use a disposable database name `trc_comm_test` on loopback. Do not point this at the hosted project.

```
TRC_HARNESS_ENV=local TRC_LOCAL_DATABASE_URL=postgresql://trc:trc@127.0.0.1:5432/trc_comm_test node scripts/communications/_local-apply.mjs
TRC_HARNESS_ENV=local TRC_LOCAL_DATABASE_URL=postgresql://trc:trc@127.0.0.1:5432/trc_comm_test node scripts/communications/communications-integrity-db.mjs
```

The apply script runs `20261230` through `20261239` twice. The harness uses a mocked provider path and does not call Meta, Termii, Africa's Talking, or Resend.

In the admin Communications Hub, use Dry run before any real queue. Send to allowlist only after `test_allowlist` contains administrator user ids. Queue eligible members stays refused while test mode is on.

## Delivery status truth (code vs live providers)

| Stage | What the row means |
| --- | --- |
| `pending` / `processing` | Queued or claimed. No provider acceptance. `pending` also holds transient failures waiting on exponential backoff (`1m * 2^attempt_count` while `attempt_count < 4`; the next failure is terminal). |
| `sent` | Provider accepted the send (message id required for WhatsApp, SMS, email). Not a handset receipt. |
| `delivered` / `read` | Verified provider webhook only. |
| `failed` / `suppressed` | Terminal in Hub counts (not auto-retried). Consent withdrawal and missing contact suppress permanently. Admin **Retry transient failures** only advances deferred non-quiet `pending` rows. |

Automated evidence: Vitest covers acceptance guards, consent block reasons, retry eligibility, worker permanent vs transient marks, and outbox worker HTTP routes (`runWorkerDispatch`: auth, claim paging, consent preflight skips, failure classification, `mark_failed` visibility). The local communications harness covers attempt exhaustion, `trc_comm_retry_transient`, and consent withdrawn at both `claim_due` and `preflight` without provider secrets.

### Residual items that need live credentials

These cannot be verified in CI without provider accounts and dashboard webhooks — tracked as checklist §H above:

- Meta WhatsApp template approval and real Graph acceptance / status callbacks (`sent` → `delivered` → `read` / `failed`).
- Termii or Africa's Talking acceptance ids and delivery / STOP callbacks against a real number.
- Resend acceptance id plus `email.delivered` / bounce / complaint webhooks with Svix signing.
- Web Push VAPID send to a real browser endpoint (2xx acceptance path is unit-tested with mocks).
- End-to-end worker tick with Vault `trc_comm_worker_secret`, `worker_url`, and `pg_cron` / `pg_net` on the hosted database.
- That administrators see live failure rows after a real provider reject (Hub UI labels and counts are covered in unit tests; live overview RPC needs a configured service role and admin session).
