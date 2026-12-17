# TRC Connections API

Base path: `/api/connections/*` (one catch-all Next route handler → framework-free router in
`src/lib/connections/api/router.ts`). Authentication is the existing TRC session; there is no second account system.
Every request is authorised on the server from the session user. A client-supplied user id is never trusted.

- Members must have role `member` and have **activated** Connections (`POST /activate`) before any other member route.
- `admin/*` routes need `clan_admin` or above (existing RBAC). Non-staff get 403.
- While `TRC_CONNECTIONS_ENABLED=0`, member routes return 503 `{code:"unavailable"}`.
- JSON bodies are capped at 64 KiB. Photos/videos use multipart upload routes (below).

## Envelope

Success `200`: `{ "ok": true, ...fields }`. A bare list is returned as `{ "ok": true, "data": [...] }`.
Error: `{ "ok": false, "code": "<machine_code>", "error": "<human message>" }`.

| Status | Meaning |
|---|---|
| 400 | `invalid_*` validation (bad id, filter, criteria, answer, input) |
| 401 | no session / bad webhook signature |
| 402 | `entitlement_required`, `blueprint_limit`, insufficient TRC Coin |
| 403 | not activated, wrong role, pillar disabled, blocked, not a participant, staff only |
| 404 | not found **or not visible to you** (hidden/blocked members are indistinguishable from missing) |
| 405 / 404 | wrong method / unknown endpoint |
| 409 | state conflict (already responded, duplicate) |
| 429 | rate limit (likes, interests, introductions, challenges per window) |
| 503 | feature gated or provider not configured |

Listing endpoints take `page` and `pageSize` (default 20, max 50).

## Member endpoints

**Profile and setup**: `GET config` · `GET me` · `POST activate` (collects DOB once, 18+ enforced, DOB never echoed) · `PATCH profile` · `POST profile/snooze` · `POST profile/status` (`deactivate|reactivate|delete`) · `POST profile/whatsapp` · `GET questions?pillar=` · `GET|PUT answers`

**Discovery**: `GET|POST discover` (`pillar, ageMin, ageMax, genders, country, stateRegion, city, radiusKm, verifiedOnly, criteria, sort, travel`) · `GET profiles/:id?pillar=` · `POST react` (`like|pass`) · `POST save` · `GET saved` · `GET likes` · `GET|POST searches` · `DELETE searches/:id` · `GET searches/:id/run`

Pipeline order: adult → pillar enabled → intention fit → visibility → blocks → dealbreakers (both directions) → filters → rank.
Paid Boost/Spotlight only reorders members who already passed every earlier step. Advanced filters need the `advanced_search` entitlement. Travel mode needs `travel_mode`.

**Matches and chat** (the active match is the single authorisation; unmatch and block close everything):
`GET matches` · `POST matches/:id/unmatch` · `GET matches/:id/chat` · `GET|POST matches/:id/messages` (text and stickers only; media is refused by service and by a DB trigger) · `GET matches/:id/suggestions` (tappable openers/replies/questions from the other member's *disclosed* interests, flaws and dealbreakers) · `GET|POST matches/:id/whatsapp` (OFF by default; owner enables) · `POST matches/:id/whatsapp/request` · `GET challenge-games` · `GET|POST matches/:id/challenges` · `POST matches/:id/challenges/:cid/(accept|decline|cancel)`

**Safety**: `GET|POST blocks` · `DELETE blocks/:id` · `POST reports`

**Requests and activities**: `GET|POST requests` · `GET requests/feed` · `PATCH requests/:id` · `POST requests/:id/(publish|status|interests)` · `GET requests/:id/interests` · `GET interests/mine` · `POST interests/:id/(decide|reopen|withdraw)` · `GET|POST activities` · `POST activities/:id/(rsvp|cancel)`

**Introductions (double consent)**: `GET|POST introductions` · `POST introductions/:id/(respond|revoke)`. Neither party's contact or identity is exposed to the other until both accept; 30-day pair cooldown.

**Nikah and Wali**: `GET wali` · `POST wali/invite|accept|decline` · `POST wali/:id/revoke` · `PATCH wali/:id/scopes` · Wali-side: `GET wali/members` · `GET wali/members/:mid/(profiles|requests|introductions)` · `POST wali/members/:mid/advise`. A Wali sees only what the member scoped, every view is audited, and a Wali cannot message or match on the member's behalf.

**Media**: `GET me/media` · `GET media/:id/url?part=main|poster` (short-lived signed URL, authorised per viewer) · `DELETE media/:id` · `POST media/:id/primary` · `POST photo-access {granteeId, scope}` · `DELETE photo-access/:granteeId`
Uploads (multipart, session required):
- `POST /api/connections/media/photo` fields `file`, `isPrivateAlbum=1|0`
- `POST /api/connections/media/video` fields `file`, `poster`, `durationSeconds`, `isIntro=1|0`, `isPrivateAlbum=1|0`

Originals stay in the private bucket. Viewers receive `display`, `blurred` or `silhouette` variants generated **server-side** (`sharp`); blur is never a CSS effect. Videos expose only a blurred poster unless the viewer is granted or the owner chose normal photo mode.

**Verification**: `POST verification/start` (503 without Didit credentials) · `POST verification/manual`

**Monetisation (TRC Coin ledger only)**: `GET products` · `GET purchases` · `POST purchases {productCode, idempotencyKey}` · `POST purchases/:id/refund`. Debits go through the existing ledger RPC; the same idempotency key never charges twice. No coin is minted.

**Blueprint**: `GET|POST blueprints` · `PATCH|DELETE blueprints/:id` · `GET blueprints/:id/recommendations` · `POST blueprints/:id/candidates/:cid {action: viewed|saved|dismissed|muted|like|interest_submitted}`
Evaluation order never changes: eligibility → dealbreakers → MUST HAVE → weighted fit → threshold → rank. Undisclosed is never a match. Cached candidate rows are revalidated against live state on every read.

## Staff endpoints (`admin/*`)

`overview?days=` (aggregate only, no member rows) · `media` · `media/:id/moderate` · `reports` · `reports/:id` · `profiles/:id/(suspend|reinstate)` · `verification` · `verification/:id/decide` · `products` · `PATCH products/:code` · `purchases` · `purchases/:id/refund` · `audit` · `questions` · `PATCH questions/:id` · `settings` · `PATCH settings`

Every mutating staff action requires a reason where it changes a member's standing and writes a row to `connections_audit_logs`.

## Other routes

| Route | Auth | Purpose |
|---|---|---|
| `POST /api/connections/process-due` | `x-trc-worker-secret` / Bearer, or clan admin | Worker tick (Watch, digests, expiry, reconciliation) |
| `POST /api/webhooks/didit` | HMAC signature + timestamp (±300 s) | Verification result; idempotent via `connections_webhook_events` |

## Rate limits

Likes/day (free) 50 · interests/day 20 · introductions/day 5 · challenges/hour 6 · active requests 2 (free) / 6 (premium).
Constants live in `LIMITS` in `src/lib/connections/settings.ts`; counters in `connections_rate_events`.
