# Communications hub setup

The application queues messages. It does not send WhatsApp, SMS, email, or Web Push until the credentials below are present and a dispatch run records a provider acceptance. Do not commit real values.

## Environment variables

```
META_WHATSAPP_TOKEN=
META_WHATSAPP_PHONE_NUMBER_ID=
META_WEBHOOK_VERIFY_TOKEN=
META_APP_SECRET=
TRC_SMS_PROVIDER=termii
TRC_SMS_API_KEY=
TRC_SMS_SENDER_ID=
RESEND_API_KEY=
TRC_FROM_EMAIL=
WEB_PUSH_VAPID_PUBLIC_KEY=
WEB_PUSH_VAPID_PRIVATE_KEY=
WEB_PUSH_VAPID_SUBJECT=mailto:live@theremnantclan.com
NEXT_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY=
TRC_COMM_DISPATCH_SECRET=
SUPABASE_SERVICE_ROLE_KEY=
```

`NEXT_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY` is the same public key as `WEB_PUSH_VAPID_PUBLIC_KEY`. The private key stays on the server.

## Human steps still required

1. Apply migrations `20261230` through `20261233` with your normal Supabase migration process. Do not run them from this repository task against production until reviewed.
2. In Meta Business Manager, approve WhatsApp templates named `trc_voting_open`, `trc_voting_closing`, `trc_round_results`, `trc_raffle_result`, `trc_host_live`, `trc_affiliate_live`, `trc_session_reminder`, and `trc_sponsor_offer`. Sponsor templates must be marketing templates.
3. Set the webhook URL to `https://<your-app>/api/communications/webhooks/meta` and the verify token to `META_WEBHOOK_VERIFY_TOKEN`.
4. Create a Termii or Africa's Talking sender ID and put the key in `TRC_SMS_API_KEY`.
5. Generate VAPID keys and set both the server and `NEXT_PUBLIC` public key.
6. Call `POST /api/communications/dispatch` with an admin session or `x-trc-comm-secret`. A queued row is not a sent message.

Phone OTP requests are stored even when SMS delivery is not configured. They do not mark the number verified.

Database triggers queue competition publication when a Box event is inserted, voting-open and results messages when its status becomes `voting` or `completed`, and raffle open, close, and personal-result messages when a draw status changes. Those triggers never roll back the original write. A voting-closing reminder still needs a scheduler. `pg_cron` was not enabled from this change.
