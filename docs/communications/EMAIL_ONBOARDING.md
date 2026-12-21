# TRC transactional email onboarding

TRC uses Resend as its primary external notification provider. This guide is for TRC email only; it does not authorise using another brand's SMS sender ID.

## 1. Verify a TRC sending domain

1. Sign in to the [Resend dashboard](https://resend.com/).
2. Open Domains and add a domain or subdomain that TRC owns or is authorised to use.
3. Add the DNS records Resend provides, including SPF/DKIM and any return-path records shown in the dashboard.
4. Wait until Resend marks the domain Verified.

A dedicated transactional subdomain such as `notify.your-domain.example` can separate notification sending. Replace the example with a real domain controlled by TRC. Do not use Fliptrybe's domain unless its owner explicitly authorises TRC to send from it.

## 2. Choose the sender address

Use an address on the verified domain, for example:

`The Remnant Clan <notifications@your-verified-domain.example>`

Set the exact display-name/address value as `TRC_FROM_EMAIL`. The adapter fails closed until a sender address is explicitly configured; it does not substitute a guessed fallback.

## 3. Create the Resend API key

Create a server-side Resend API key. Prefer a send-only key and restrict it to the verified domain where available. Set these values in the TRC Render environment:

- `RESEND_API_KEY` — Resend API key.
- `TRC_FROM_EMAIL` — sender name and address on the verified domain.

Compatibility aliases `TRC_RESEND_API_KEY` and `TRC_RESEND_FROM_EMAIL` are accepted, but use the standard names above. Never put credentials in a `NEXT_PUBLIC_*` variable, Git commit, issue or chat.

## 4. Configure delivery webhooks

Create a Resend webhook pointing to:

`https://the-remnant-clan-6s24.onrender.com/api/communications/webhooks/resend`

Subscribe to `email.delivered`, `email.bounced` and `email.complained`. Copy the signing secret from that webhook's details into Render as `RESEND_WEBHOOK_SECRET`. The TRC endpoint verifies Svix signature headers before changing outbox status. A bounce or complaint is recorded as a failure; a complaint also opts the recipient out of email.

## 5. Run a controlled test

1. Keep the Communications Hub in test mode.
2. Add only an administrator's TRC user ID to the test allowlist.
3. Configure the communications worker URL and its shared secret using the existing Communications Hub setup guide.
4. Set a small email test budget/rate card in the Hub.
5. Send a test email to an address you control.
6. Confirm provider acceptance produces a Resend message ID, then confirm the outbox changes to Delivered only after the signed `email.delivered` webhook arrives.
7. Verify bounce/complaint handling before widening the audience.

Do not turn off test mode or enable broad audience fanout until acceptance and signed callbacks are verified.

## 6. Current TRC coverage

- Raffle settlement always creates an in-app result for every ticket holder.
- Raffle winner/non-winner emails are queued only when a member has an email address stored in `member_audience_crm.email` and explicitly opts in to **Competition and raffle updates → Email** in TRC notification preferences.
- LIVE alerts and sponsor marketing have separate preferences. Sponsor marketing requires its own explicit opt-in.
- The outbox can send email, but wallet, Ajo/Isusu and Trader event sources must be connected individually before those products can be described as sending transactional emails.
- Phone verification OTP still uses SMS. This email setup does not replace that flow.

See [Communications Hub setup](./SETUP.md) for worker scheduling, Vault, safeguards and release checks.
