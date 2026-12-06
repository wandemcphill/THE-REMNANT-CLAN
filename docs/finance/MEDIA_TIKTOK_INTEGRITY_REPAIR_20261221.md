# Media + TikTok integrity repair — PR #16

**Branch:** `fix/trc-media-tiktok-integrity`  
**Base:** `main` @ `3d20bb3ce472e5e6a79637eed0ced833eed7b95f`  
**Migrations:**
- `20261221_trc_media_verification_server_only_tiktok_durable.sql`
- `20261223_trc_tiktok_replay_identity_guard.sql`
- `20261225_trc_tiktok_sender_handle_replay_guard.sql` (forward repair)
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
- The URL match helper requires exact equality with the canonical verified secure URL. Client mirror helpers match that contract.

### TikTok support allocation

- Allocation failures return structured results after persisting durable failed/pending status.
- Allocation resolves the canonical gift by external event ID first.
- Replay identity requires the same canonical gift, application, Box event, coin amount and recipient.
- Existing support rows are resolved **before** any failed-status write so contradictory retries cannot clobber an allocated gift.
- Metadata maps `sender_tiktok_handle` (actual column) into JSON key `sender_handle`.
- Concurrent duplicate deliveries serialize on an advisory lock and the unique external-event index; one credit only.
- Unique index verification is fail-closed for historical TikTok duplicates; no automatic deletion.

## Execution evidence (local disposable Postgres)

Environment: Docker Postgres 16 on `127.0.0.1:55432` (`trc_test`). Remote Supabase / production not touched.

```
PASS schema_media_record_service_role_only
PASS schema_media_canonical_url_exact
PASS schema_tiktok_sender_column
PASS schema_tiktok_strict_replay_identity
PASS schema_tiktok_external_unique_index
PASS table_writes_revoked_from_clients
PASS permission_authenticated_cannot_record
PASS media_duration_bounds
PASS media_url_exact_match
PASS media_consume_requires_application
PASS tiktok_first_ingest
PASS tiktok_identical_replay
PASS tiktok_replay_application_mismatch
PASS tiktok_replay_gift_mismatch
PASS tiktok_replay_amount_mismatch_no_clobber
PASS tiktok_replay_recipient_mismatch
PASS tiktok_unknown_external
PASS tiktok_support_ambiguous
PASS tiktok_concurrent_duplicate
PASS migration_repair_idempotent
PASS migration_index_existing_idempotent
failed: []
```

Also: `vitest` media unit tests PASS (11); `tsc --noEmit` PASS; `next build` PASS.

## Defects repaired in this execution pass

1. Blocking: ingest referenced nonexistent `v_gift.sender_handle` → fixed to `sender_tiktok_handle` (in-place on unmerged 20261221/20261223 + forward 20261225).
2. Replay amount/scope/recipient mismatches no longer clobber already-allocated gifts.
3. Harness now executes live DB mutations on disposable local Postgres instead of schema-only greps / SKIPPED fixtures.
4. Client URL match mirror aligned to exact equality.

## Remaining known gaps (out of immediate blocking path)

- Upload-intent / Cloudinary public_id folder binding hardening.
- Direct `photo_text` RPC path that can store video-like URLs without verification.
- Client UPDATE policy on box application media columns.

## Non-actions

- No production migration apply
- No PR merge or deployment
- No Paystack/Korapay enablement
- No historical ledger or support-event repair
