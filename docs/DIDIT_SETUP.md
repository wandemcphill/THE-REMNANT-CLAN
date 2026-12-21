# Didit identity verification setup

## Current integration scope

TRC already contains a Didit V3 hosted-session integration, a signature-checked webhook, replay protection, and an audited manual-review fallback. The current route is wired to **TRC Connections profile verification**. It does not automatically replace the separate trader KYC upload/review workflow under `/traders/apply` and `/admin/traders`.

A signed-in member starts the flow through:

- `POST https://the-remnant-clan.onrender.com/api/connections/verification/start`
- Didit webhook: `https://the-remnant-clan.onrender.com/api/webhooks/didit`

The Connections API is gated by `TRC_CONNECTIONS_ENABLED=1`. Keep that feature gate aligned with the product's launch/compliance decision; do not change it just to make a provider readiness check turn green.

## Didit Business Console steps

1. Select the correct TRC application and environment (start with **Sandbox**).
2. In **Workflows**, create and publish a User Verification workflow. Choose the ID document, face match and liveness checks required by the product's policy, then copy the published `workflow_id`.
3. In **Developers → API keys**, create/copy an API key for that same application/environment. Keep it server-side.
4. In **Developers → Webhooks**, add an HTTPS destination:
   - URL: `https://the-remnant-clan.onrender.com/api/webhooks/didit`
   - Webhook version: `v3`
   - Event: `status.updated` (the TRC handler currently processes session status decisions).
5. If the Didit application restricts callback domains, allow `https://the-remnant-clan.onrender.com`.
6. Reveal and copy that destination's signing secret. Each destination has its own secret.
7. Use **Send test event** for `status.updated` to test the webhook before trying a real member session.

## Render environment variables

Open [the TRC Render service environment](https://dashboard.render.com/web/srv-dcepf7ek1f9s73b2sur0) and add these as server-only values:

- `DIDIT_API_KEY` — API key from the selected Didit application/environment.
- `DIDIT_WORKFLOW_ID` — ID of the published User Verification workflow.
- `DIDIT_WEBHOOK_SECRET` — signing secret for the webhook destination.
- `DIDIT_BASE_URL=https://verification.didit.me` — already present on the current Render service.
- `DIDIT_WEBHOOK_SECRET_PREVIOUS` — optional; only set during secret rotation, then remove after Didit's previous-secret overlap ends.

Do not add the API key or webhook secret to `NEXT_PUBLIC_*`, client code, GitHub, or a support chat. Save the new values and deploy the service.

## Acceptance test

1. In Didit, send a signed `status.updated` test event and confirm the webhook receives a 2xx response.
2. Sign in to TRC with an allowlisted test account and start a Connections verification.
3. Confirm a Didit hosted session opens.
4. Complete the sandbox verification and confirm the signed webhook updates the same member's record and posts the in-app status notification.
5. Test declined and in-review outcomes as well. A redirect back to TRC is not proof of approval; only the verified webhook or an audited staff decision can approve the member.

Didit's V3 hosted flow creates a session with `POST /v3/session/`, using `workflow_id` and `vendor_data`, and then sends the decision using the configured webhook. See the [Didit session flow](https://docs.didit.me/getting-started/user-verification-journey) and [webhook setup guide](https://help.didit.me/integration/webhooks-basics).

## Trader KYC is a separate scope

If Didit should also verify trader applicants, that requires an explicit integration into the trader onboarding and trader review decision flow. Do not treat a Connections verified badge as a trader compliance approval. The current trader procedure stores private evidence and requires an owner decision; see `docs/finance/KYC_REVIEW_PROCEDURE.md`.
