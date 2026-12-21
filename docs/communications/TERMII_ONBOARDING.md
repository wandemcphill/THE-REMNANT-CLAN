# TRC sender ID and Termii account setup

TRC will use the Termii account already owned by the platform. Do not create a second Termii account unless the account owner specifically requests it.

## 1. Register the TRC sender ID

Sign in to the [Termii Dashboard](https://app.termii.ai/).

Request a new alphanumeric Sender ID with these values:

| Field | Value |
|---|---|
| Sender ID | `TRC` |
| Country | Nigeria |
| Company | The exact registered company/legal name on this Termii account |
| Use case | `TRC uses this sender ID for member identity-verification codes, phone OTPs, account-security notices and transactional service notifications. It is not used for unsolicited promotional messages.` |

`TRC` is three characters, which meets Termii's documented 3–11 character range for an alphanumeric sender ID. The company field is required and must match the legal business name associated with the account; do not substitute a guessed name.

Submit the request and wait until the sender ID status is **active**. A request being received or marked pending does not make the sender usable. Termii says sender-ID requests are reviewed by its team and that account managers may contact the business.

Check the sender status in the dashboard. The official Sender ID API can also list all the account's sender IDs and their statuses.

## 2. Confirm the API key and account Base URL

In Termii Dashboard:

1. Open **Settings**.
2. Select **API token**.
3. Copy the API key.
4. Copy the account-specific **Base URL** shown on that same page.

The Base URL belongs to the Termii account and is used to route API calls to the right regulatory region. Do not assume that every account uses `https://api.ng.termii.com`; use the exact URL in this account's dashboard.

## 3. Enable the DND route for transactional messages

TRC uses these SMS categories:

- DND route: phone OTPs, identity verification codes, password/security notices and essential transactional messages.
- Generic route: only opted-in marketing messages such as sponsor offers and promotions.

Ask your Termii account manager or Termii Support to confirm that DND/transactional delivery is enabled for this account and sender ID. The DND route is for legitimate transactional/critical messages; it is not permission to send unsolicited marketing.

Termii's support contact is [support@termii.com](mailto:support@termii.com). Include the account email and Sender ID `TRC` in the request. Do not send the API key in the email.

Suggested message to Termii:

> Please enable/confirm the DND transactional SMS route for our existing account and approved sender ID TRC. We use it only for member phone verification OTPs, identity-verification codes, account-security alerts and essential transactional account notices. Promotional messages will use the generic route only where members have explicitly opted in.

## 4. Register the delivery and inbound webhook

In Termii's dashboard webhook settings, register:

`https://the-remnant-clan.onrender.com/api/communications/webhooks/termii`

Configure delivery reports and inbound message callbacks where the account supports them. Set the webhook signing secret and copy the same value to Render as `TRC_TERMII_WEBHOOK_SECRET`.

The TRC webhook validates the `X-Termii-Signature` header as HMAC-SHA512 over the raw request body. Invalid or unsigned callbacks are rejected. It also handles inbound STOP requests and provider delivery updates.

## 5. Configure Render

Open [TRC's Render environment](https://dashboard.render.com/web/srv-dcepf7ek1f9s73b2sur0) and add these values:

| Variable | Value |
|---|---|
| `TRC_SMS_PROVIDER` | `termii` |
| `TRC_SMS_API_KEY` | API key from Termii Settings → API token |
| `TRC_SMS_SENDER_ID` | `TRC` (only after approval/active status) |
| `TRC_TERMII_BASE_URL` | Exact account-specific Base URL from Termii Settings → API token |
| `TRC_TERMII_WEBHOOK_SECRET` | Webhook signing secret |

Keep these server-side. Never use `NEXT_PUBLIC_*` names for API keys or webhook secrets. Saving the values triggers a Render deployment.

## 6. Controlled test

Do not turn off TRC Communications test mode for this setup.

1. Put the test administrator's user ID in the Communications Hub test allowlist.
2. Add a real Termii SMS rate card and a small daily test budget.
3. Confirm the worker URL and shared worker secret are connected to Supabase Vault.
4. Verify that the Sender ID is active and a Termii balance is available.
5. Send one phone-verification OTP to the administrator's verified phone number.
6. Confirm Termii returns a message ID, then confirm a signed delivery webhook advances the outbox message to delivered/failed.
7. Send STOP from the test number and confirm only SMS consent is opted out.

Only after the real accept → signed delivery callback path passes should other opted-in transactional messages be tested. Keep marketing test-only until its consent, rate card and separate generic route have been checked.

## Official Termii references

- [Sender ID registration and status API](https://developer.termii.com/sender-id)
- [API key and account Base URL](https://developer.termii.com/authentication)
- [DND / phone lookup API](https://developer.termii.com/search)
- [Termii Messaging API](https://developer.termii.com/messaging)
- [Termii Code of Conduct](https://termii.com/code-of-conduct)
