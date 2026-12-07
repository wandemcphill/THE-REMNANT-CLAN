# Communications hub setup

The code can queue messages, claim them, and call a provider. A queued row is not a sent message. Provider acceptance is not delivery. Delivery and read states come only from a verified provider callback.

Do not apply these migrations to production from this task. Do not commit real secrets.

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

These are not operational until the accounts and approvals below exist. The repository does not enable `pg_cron` or `pg_net`, and it does not contain provider credentials.

- Meta template approval for every name in the template registry.
- WhatsApp, Termii or Africa's Talking, Resend, and VAPID credentials.
- Webhook URLs and signature secrets in each provider dashboard.
- Supabase `pg_cron` and `pg_net`, `trc_comm_settings.worker_url`, and the vault secret `trc_comm_worker_secret`.
- An administrator turning `test_mode` off after a dry run, and a rate card plus `daily_budget_minor` before paid channels can leave the queue.
- Allowlist user ids for safe test delivery.

Until the scheduler section below has been run on the hosted database, automatic dispatch is not operational. Calling the worker by hand is only a manual check.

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

`20261239` does not enable extensions. If `pg_cron` is already installed it registers `trc-comm-dispatch` and `trc-comm-reminders`. The dispatch job calls `trc_comm_dispatch_tick()`, which does nothing until `pg_net`, `worker_url`, and the vault secret are all present.

## Environment variables

```
META_GRAPH_API_VERSION=v25.0
META_WHATSAPP_TOKEN=
META_WHATSAPP_PHONE_NUMBER_ID=
META_WEBHOOK_VERIFY_TOKEN=
META_APP_SECRET=
TRC_SMS_PROVIDER=termii
TRC_SMS_API_KEY=
TRC_SMS_SENDER_ID=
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

`META_GRAPH_API_VERSION` defaults to `v25.0` when it is unset. `v21.0` is not the default.

`TRC_SMS_PROVIDER` is `termii` or `africastalking`. Termii sends JSON with `api_key`, `to`, `from`, `sms`, `type`, and `channel`. OTP and non-marketing messages use `dnd`. Sponsor marketing uses `generic`. Africa's Talking is not configured unless both `TRC_SMS_API_KEY` and `TRC_AT_USERNAME` are set. That adapter posts `application/x-www-form-urlencoded` with `username`, `to`, `message`, and `from`, and treats HTTP 201 plus recipient status 100, 101, or 102 as acceptance only.

`NEXT_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY` is the same public key as `WEB_PUSH_VAPID_PUBLIC_KEY`. The private key stays on the server.

There is no built-in naira price. Paid sends wait for a row in `trc_comm_rate_card` or a cost returned by the provider. `daily_budget_minor` of 0 blocks paid channels.

## Webhooks

- Meta: `https://<your-app>/api/communications/webhooks/meta`. Verify token `META_WEBHOOK_VERIFY_TOKEN`. App secret `META_APP_SECRET`. Subscribe to messages and statuses.
- Termii: `https://<your-app>/api/communications/webhooks/termii`. The dashboard secret must match `TRC_TERMII_WEBHOOK_SECRET`. The route checks `X-Termii-Signature` as HMAC-SHA512.
- Africa's Talking does not sign callbacks. Set the incoming-message and delivery callback to `https://<your-app>/api/communications/webhooks/africastalking/<TRC_AT_WEBHOOK_SECRET>`.
- Resend: `https://<your-app>/api/communications/webhooks/resend` with the Svix signing secret in `RESEND_WEBHOOK_SECRET`.

## Scheduler

On the Supabase project, after review:

1. Enable the `pg_cron` and `pg_net` extensions.
2. Set `trc_comm_settings.worker_url` to `https://<your-app>/api/communications/worker`.
3. Store the same value as `TRC_COMM_WORKER_SECRET` in Vault under the name `trc_comm_worker_secret`.
4. Run `select public.trc_comm_install_scheduler();`

The dispatch job runs every minute. The reminder job runs every five minutes. Neither job sends a message by itself if the worker URL or secret is missing. Do not describe automatic dispatch as operational until those four steps are done and a worker log shows a claimed row.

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
