# Didit identity verification setup

## Current integration scope

TRC uses one account-level identity verification record shared by **Connections, Ajo / Isusu and Trader**. A member completes Didit once; the same active decision is reused in the other products. A pending Didit session is also reused across products rather than starting a second document/face capture.

A signed-in member starts or resumes the common flow through:

- `POST https://the-remnant-clan-6s24.onrender.com/api/identity/verification` with `sourceContext` set to `connections`, `ajo` or `trader`.
- Current shared status: `GET https://the-remnant-clan-6s24.onrender.com/api/identity/verification`.
- Didit webhook: `https://the-remnant-clan-6s24.onrender.com/api/webhooks/didit`.

The current TRC integration is configured in the **Flip Trybe LTD (Live)** Didit application, using a TRC-specific published workflow (`b256ff95-ef0d-4970-ba8b-e1b4b0c921ff`) and a dedicated V3 `status.updated` destination (`81e04d13-5b73-4c3f-8625-8e7680579c19`). Keep the Live API key in `DIDIT_API_KEY`; never mix Sandbox and Live credentials or hardcode credentials. Live verification sessions are billable.

The shared identity service does not turn on the Connections product or bypass its feature gate. It records identity once; each product continues to enforce its own eligibility, payment and approval rules. In particular, identity verification does **not** automatically approve a trader application or unlock trader finance access.

## Didit Business Console steps

1. Select the **Flip Trybe LTD (Live)** application.
2. In **Workflows**, create and publish a User Verification workflow. Choose the ID document, face match and liveness checks required by the product's policy, then copy the published `workflow_id`.
3. In **Developers → API keys**, create/copy an API key for that same Live application. Keep it server-side.
4. In **Developers → Webhooks**, add an HTTPS destination:
   - URL: `https://the-remnant-clan-6s24.onrender.com/api/webhooks/didit`
   - Webhook version: `v3`
   - Event: `status.updated` (the TRC handler currently processes session status decisions).
5. If the Didit application restricts callback domains, allow `https://the-remnant-clan-6s24.onrender.com`.
6. Reveal and copy that destination's signing secret. Each destination has its own secret.
7. Use **Send test event** for `status.updated` to test the webhook before trying a real member session.

## Render environment variables

Open [the TRC Render service environment](https://dashboard.render.com/web/srv-dcknge40916s73eul8lg) and add these as server-only values:

- `DIDIT_API_KEY` — API key from Flip Trybe LTD (Live).
- `DIDIT_WORKFLOW_ID` — ID of the published User Verification workflow.
- `DIDIT_WEBHOOK_SECRET` — signing secret for TRC Identity Webhook - Live.
- `DIDIT_BASE_URL=https://verification.didit.me` — already present on the current Render service.
- `DIDIT_WEBHOOK_SECRET_PREVIOUS` — optional; only set during secret rotation, then remove after Didit's previous-secret overlap ends.

Do not add the API key or webhook secret to `NEXT_PUBLIC_*`, client code, GitHub, or a support chat. Save the new values and deploy the service.

## Acceptance test

1. In Didit, send a signed `status.updated` test event (then a controlled Live session, noting Live checks are billable) and confirm the webhook receives a 2xx response.
2. Sign in to TRC with an allowlisted test account and start a Connections verification.
3. Confirm a Didit hosted session opens.
4. Complete the Live verification and confirm the signed webhook updates the same member's record and posts the in-app status notification.
5. Test declined and in-review outcomes as well. A redirect back to TRC is not proof of approval; only the verified webhook or an audited staff decision can approve the member.

Didit's V3 hosted flow creates a session with `POST /v3/session/`, using `workflow_id` and `vendor_data`, and then sends the decision using the configured webhook. See the [Didit session flow](https://docs.didit.me/getting-started/user-verification-journey) and [webhook setup guide](https://help.didit.me/integration/webhooks-basics).

## Admin fallback across all products

If Didit is unavailable, a Clan Admin / Founder can make an audited platform identity decision from the relevant desk:

- Connections: **Admin → Connections → Verification**.
- Ajo: **Admin → Ajo → Platform Identity · Admin Fallback**.
- Trader: **Admin → Traders → Shared TRC identity**.

Each fallback writes to the same account-level verification history. The newest decision is authoritative, a written reason is mandatory, and administrators cannot verify themselves. A later admin rejection or an expired/revoked Didit decision must not be hidden by an older successful result.

## Trader application review remains separate

Didit replaces the identity-check step, not the Trader finance decision. Applicants still provide their trading, settlement and contact details. Finance reviewers still review the application and decide whether to approve Trader access. The database now refuses to approve a trader unless the latest platform identity decision is active and verified. Supporting business/settlement documents may still be requested separately; do not treat an individual identity check as proof of business registration or account ownership.
