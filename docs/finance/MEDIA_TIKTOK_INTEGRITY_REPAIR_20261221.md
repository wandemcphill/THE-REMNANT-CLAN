# Media + TikTok integrity repair — PR A

**Branch:** `fix/trc-media-tiktok-integrity`  
**Base:** `main` @ `3d20bb3ce472e5e6a79637eed0ced833eed7b95f`  
**Migration:** `20261221_trc_media_verification_server_only_tiktok_durable.sql`  
**Date:** 2026-12-06

## Constraints

- No Athlete features
- No production migration apply / no PR merge by this workstream
- `payment_mode` remains paused; providers stay disabled (reaffirmed in migration)
- No harness mutations against production

## Defects fixed

### Media (P0)

| Defect | Fix |
| --- | --- |
| `trc_media_record_verification` executable by `authenticated`; SECURITY DEFINER trusted client duration/bytes/URL | Function requires `auth.role() = 'service_role'`; `REVOKE` from `PUBLIC`/`anon`/`authenticated`; binds uploader + asset from intent + Admin payload only |
| Verify route used user JWT RPC + preferred client `assetUrl` | `/api/upload/verify-battle-video` persists via `createServiceRoleClient()`; stores only Cloudinary Admin `secure_url` / `public_id` / duration / bytes |
| Consume used free `position(public_id in url)` substring | `private.trc_media_urls_match` — exact canonical URL or Cloudinary `/upload/` path segment match |
| `trc_box_submit_entry` consumed before upsert; null `application_id` left verification consumed | Upsert first; require `v_id`; consume with `p_application_id = v_id` and canonical verified URL; failed upsert rolls back unconsumed verification |
| Client table writes on verifications | `REVOKE INSERT/UPDATE/DELETE` on `trc_media_verifications` (and intents) from `authenticated`/`anon` |

### TikTok (P1)

| Defect | Fix |
| --- | --- |
| Ingest `UPDATE … failed` then `RAISE` rolled status back | Failure paths persist `failed`/`pending` + reason and **return** structured `{ ok:false, box_allocation_status, code }` |
| Early idempotent return on external id without identity checks | Lock existing support; require application / amount / gift-event match; mismatch returns error (no silent redirect) |
| Live-gift assumed raise-based failure | Route reads durable `ok` + `box_allocation_status` from RPC jsonb |
| Unique index history | Kept existing `box_support_events_external_uidx`; harness **reports** duplicate historical rows if any (does not delete) |

## App changes

- `src/app/api/upload/verify-battle-video/route.ts` — service-role record; ignore client URL/duration as authority
- `src/lib/upload-media.ts` — uses Admin canonical `assetUrl` from verify response
- `src/app/api/automation/live-gift/route.ts` — durable structured ingest failures
- `src/lib/media/battle-video-url-match.ts` — unit-testable URL match rules

## Tests

- Unit: `src/lib/media/battle-video-verification.test.ts` (duration bounds, ownership, URL match)
- DB: `scripts/finance/media-tiktok-integrity-db.mjs` — fail-closed staging; schema/permission probes without live flag; mutation cases skipped honestly when URL/seed unavailable

## Non-actions

- No production apply
- No payment enablement
- No historical ledger compensation
- Optional staff retry helper not added (ingest + live-gift retry with same external id is sufficient)
