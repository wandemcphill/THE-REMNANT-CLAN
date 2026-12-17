# TRC Connections: database schema

Three additive migrations, all `create table if not exists public.connections_*`. No existing table is altered
destructively, no existing row is rewritten, and there is **no second wallet, auth, DM or group system**.

## Access model

- Every `connections_*` table has RLS enabled with **no policies** (deny-all). Browsers and the anon/authenticated roles
  cannot read or write them. All access is through the server (service role) behind the router's authorisation.
- `auth.uid()` = `profiles.id`. Foreign keys point at the existing `profiles`.
- Original media lives in the **private** Storage bucket; the table stores only object keys.

## Tables

### Core (`20261370`)
| Table | Notes |
|---|---|
| `connections_settings` | Singleton row: Blueprint config overrides (thresholds, caps, Watch switch). |
| `connections_profiles` | One row per activated member. Pillars enabled, per-pillar visibility (`discoverable`, `private_browsing`, `request_only`, `completely_hidden`), intentions, interests, coarse geo cells only (`lat_cell`, `lng_cell` rounded to 0.02°), photo mode, completion score, status. |
| `connections_private_dob` | Full DOB, collected once at activation. Locked (update/delete blocked by trigger), never returned by any API; only age is derived. CHECK + trigger enforce 18+. |
| `connections_profile_sensitive` | Religion/denomination/ethnicity with explicit per-field `disclose_*` consent. Undisclosed values are never used for matching. |
| `connections_private_contact` | Optional WhatsApp number, only reachable through the per-chat consent flow. |
| `connections_geo_places` | Country → region → city → locality hierarchy with approximate centres. |
| `connections_question_bank`, `connections_answers` | Admin-managed questionnaire; answers with per-answer dealbreaker flag. |
| `connections_media` | Photos/videos: owner, kind, private key, moderation status, intro/private-album flags, poster key. |
| `connections_photo_permissions` | Grants (`single_image`, `selected_images`, `private_album`), revoked on unmatch/block. |
| `connections_verification_records` | Didit session or manual review, reviewer + reason for manual decisions. |
| `connections_webhook_events` | Idempotency ledger (unique provider event id) for replay protection. |
| `connections_saved_searches`, `connections_audit_logs` | Member searches; immutable staff/system audit trail. |

### Social (`20261371`)
| Table | Notes |
|---|---|
| `connections_reactions`, `connections_saved_profiles`, `connections_profile_views` | Likes/passes (unique per actor/target/pillar), saves, views. |
| `connections_matches` | Canonical ordered pair per pillar (`user_a < user_b`), status `active|unmatched|blocked`. The single authorisation for chat, media grants and WhatsApp. |
| `connections_chat_whatsapp` | Per-chat WhatsApp state. Default off; owner enables; requests recorded. |
| `connections_chat_challenges` | In-chat quiz/game challenge → points at a platform `trc_challenges` row (entry fee 0). |
| `connections_requests`, `connections_request_interests` | Requests, interest submissions (unique per member/request), decisions. |
| `connections_introductions` | Third-party introductions with two independent consents and a pair cooldown. |
| `connections_wali_links`, `connections_wali_audit` | Wali relationship, scoped permissions, every Wali view logged. |
| `connections_activities`, `connections_activity_rsvps` | Group/activity listings with own RSVP list and a nullable `group_ref` (no new group engine). |
| `connections_reports`, `connections_rate_events` | Abuse reports; sliding-window rate counters. |

Chat messages themselves are stored in the **existing Direct Messages tables** via a bridge. A DB trigger rejects
media attachments in a Connections thread, and a block closes the thread.

### Monetisation and Blueprint (`20261372`)
| Table | Notes |
|---|---|
| `connections_products` | Catalogue priced in TRC Coin (fiat values display only). |
| `connections_purchases` | Idempotent per `(user, idempotency_key)`; links to the existing coin ledger transaction. Refunds reverse through the ledger RPC. |
| `connections_entitlements` | Time-boxed grants (`boost`, `spotlight`, `advanced_search`, `travel_mode`, `blueprint_plus`, `premium`). Expire by `expires_at`, never by deleting rows. |
| `connections_blueprints` | Criteria JSON, threshold, Watch settings, indexed selection keys (`key_country`, `key_genders`) so an event only touches relevant Blueprints. |
| `connections_blueprint_candidates` | **Cache** of qualifying members. Revalidated against live state on every read. |
| `connections_blueprint_deliveries` | **De-duplication authority**: unique `(blueprint, candidate, candidate_version)`; statuses `sent`, `queued_digest`, `suppressed_duplicate`, `suppressed_ineligible`, `failed`. |
| `connections_jobs` | Durable queue. Partial unique index on `(dedupe_key)` while pending coalesces bursts; `connections_claim_jobs` uses `FOR UPDATE SKIP LOCKED`, retries, dead-letter. |

## Invariants enforced in SQL (asserted by `scripts/db/connections-migration.test.mjs`)

- Under-18 DOB is rejected by the database; a stored DOB is locked against edits.
- Media caps and a single intro video per member.
- The audit log is append-only.
- Mutual likes create exactly one match per pair, atomically (`trc_connections_post`).
- A block cascades (closes the match and the thread).
- The active match is the single authorisation for DMs, and media in a Connections thread is rejected by trigger.
- Coin purchase and refund are idempotent and reuse the existing ledger (no new wallet).
- Job claiming (`connections_claim_jobs`, `FOR UPDATE SKIP LOCKED`) and pending-job de-duplication.
- Client roles are denied on every `connections_*` table.

The script refuses any non-loopback database URL and reads `TRC_TEST_DATABASE_URL`.

> These SQL assertions are written and wired into CI but have **not been executed against a database in this
> environment** (no Docker/Postgres available). The same rules are also enforced and tested in the service layer
> (see `REPORT.md`).