# Media + TikTok integrity repair — PR #16

**Branch:** `fix/trc-media-tiktok-integrity`  
**Base:** `main` @ `3d20bb3ce472e5e6a79637eed0ced833eed7b95f`  
**Migrations:**
- `20261221_trc_media_verification_server_only_tiktok_durable.sql`
- `20261223_trc_tiktok_replay_identity_guard.sql`
**Date:** 2026-12-06

## Constraints

- No Athlete features
- No production migration apply / no PR merge by this workstream
- No payment enablement
- No production harness mutations
- No historical support-event deletion or rewrite

## Implemented corrections

### Battle-video verification

- `trc_media_record_verification(jsonb)` is service-role-only; client roles are revoked.
- Verification rows can only be written by the server-side Cloudinary verification route.
- The route obtains the authenticated uploader from the server session, verifies the reserved upload intent, and reads resource type, duration, bytes, public ID and secure URL from the Cloudinary Admin API.
- The browser cannot supply authoritative metadata or replace the canonical Cloudinary URL.
- The submit RPC first upserts the pending application, requires a returned application ID, then consumes the verification inside the same database transaction.
- A failed upsert or consumption failure rolls back the application change and leaves the verification unconsumed.
- The URL match helper now requires exact equality with the canonical verified secure URL. The submit RPC overwrites any browser-supplied video URL with that stored canonical URL before calling the helper.

### TikTok support allocation

- Allocation failures return structured results after persisting durable failed/pending status; they do not raise after an update and roll back that status.
- Allocation resolves the canonical gift by external event ID first. A supplied gift UUID can only confirm that canonical row; it cannot select another gift.
- Replay identity requires the same canonical gift, application, Box event and coin amount.
- Recipient handle must match the contestant's TikTok handle. Where existing support metadata contains a recipient, it must also match the canonical gift.
- A canonical gift pointer to a different support row, a missing pointed-to row, ambiguous canonical events, or ambiguous support-event records fail safely without another credit.
- Correct replays return idempotent success and do not increment support a second time.
- The canonical gift's state/pointer is repaired only after all replay identity checks succeed.
- New support metadata records canonical gift ID and recipient handle while preserving `trusted_ingestion=true` and `provider_independently_verified=false`.
- The existing base migration defines `box_support_events_external_uidx` on `(source, external_event_id)` for non-null external IDs. The follow-up migration verifies that definition. It creates a unique TikTok-scoped index only if the named index is absent; historical duplicates cause a fail-closed migration error, never automatic deletion.

## Tests and verification status

- Existing unit tests cover the media URL and duration helper logic.
- The staging harness now includes schema checks for the service-role-only RPC, table write revocations, canonical URL-consume helper, actual unique-index definition, replay identity comparisons and historical duplicate presence.
- Authenticated direct-RPC permission probe is available only in explicitly enabled isolated staging mode.
- The harness still marks fixture-dependent duration boundary, failed-upsert rollback, replay mismatch, duplicate/concurrent ingest and retry cases as **SKIPPED** until dedicated seeded staging fixtures are supplied.
- A green schema probe is not evidence that the end-to-end DB mutation cases passed.
- No staging database has been accessed or modified in this work session.

## Non-actions

- No production migration apply
- No PR merge or deployment
- No Paystack/Korapay enablement
- No historical ledger or support-event repair
