# Finance and Admin Security Review — 2026-12-09

Status: review complete for the code paths listed below. Remediation status is in the section "Remediation status (2026-12-09)" at the end of this document. Each privilege change went through an independent security review before merge and was applied to the live database with a `schema_migrations` row.

## Scope and method

- UI: 50 files under `src/components/finance`, `cashout`, `admin`, `src/app/admin`, `src/app/wallet`, `src/app/cashout`, `src/app/trader`, `src/app/marketplace`.
- Client-side writes to finance tables and every `.rpc(...)` call from those components.
- Server routes that touch money, KYC, or webhooks: `src/app/api/webhooks/paystack/route.ts`, `src/app/api/finance/kyc/document-url/route.ts`, and the Paystack provider signature check in `src/lib/finance/providers/paystack.ts`.
- SQL: for each finance RPC, the latest `create or replace function` definition, its `security definer` setting, and its auth or role gate. Grants and revokes were checked across all migrations.
- Not covered: a full line-by-line read of every RPC body, and the live database state. The live `pg_policies`, `information_schema.role_table_grants`, and function ACLs were not inspected, so anything that depends on them is marked unverified.

## Controls verified (evidence)

- Paystack webhook verifies the request's Paystack signature header (picked by `pickSignatureHeader`) with HMAC-SHA512 and a timing-safe comparison before parsing (`paystack.ts` ~143–154; webhook route checks it first). Unsigned requests get 401.
- KYC document URL: requires a signed-in user, requires the platform-owner role, validates the storage path against an owner-scoped pattern, and fails closed if the access audit row cannot be written. The signed URL TTL is 120 seconds.
- `trc_coin_update_finance_settings`: `security definer`, `auth.uid()` plus owner role check.
- `trc_trader_review_application`: `security definer`; allows only the service role or `private.trc_coin_is_finance_reviewer()`; rejection requires a reason.
- `trc_raffle_set_winner_count`: `security definer`; owner-only (`private.is_platform_owner()`); winner count frozen after the first ticket.
- `trc_coin_request_high_value_transfer`, `trc_coin_decide_high_value_transfer`, `trc_treasury_search_recipients`, `trc_p2p_admin_resolve`: `security definer` with `auth.uid()` and role gates (checked on the latest definitions).
- Member-owned RPCs (`trc_p2p_create_order`, `trc_p2p_submit_proof`, `trc_p2p_open_dispute`, `trc_p2p_confirm_release`, `trc_raffle_buy_tickets`, `trc_coin_convert_prize_to_ordinary`, `trc_claim_daily_promotional`, `trc_coin_create_buyback_order`, `trc_trader_upsert_offer`): `security definer` with an `auth.uid()` binding. Their ownership logic was not fully read.
- `apply_synced_tiktok_profile`, `apply_synced_affiliate_tiktok`, `record_affiliate_gift_event`: explicitly revoked from `anon` and `public` in `20261202_audit_security_fixes.sql`.
- `complete_username_reset` and `request_username_reset`: `public` revoked, then re-granted to `anon, authenticated` by design. Reset codes are checked for active status.

## Findings

### F1 — MEDIUM: `sweep_expired_coin_subscriptions()` is executable by `anon` and `authenticated`

- Source: `supabase/migrations/20261130_coin_subscriptions_and_movie_trailers.sql` lines 155–188 (`security definer`, `grant execute ... to anon, authenticated`, no caller check, no later revoke).
- Impact: any unauthenticated client can call a global sweep. It expires subscriptions past `expires_at` and pauses every active `coin_listings` row whose owner has no active subscription.
- Mitigation today: the function only acts on rows that are already past due, which the scheduled job also does, so real-world impact looks limited to timing. It is still a global, unauthenticated mutation of marketplace state.
- Recommended fix (needs review before applying): revoke from `anon` and `authenticated`; keep execute for `service_role` and the cron owner only.

### F2 — LOW: `record_trailer_engagement(uuid, text)` is executable by `anon`

- Source: `20261130_coin_subscriptions_and_movie_trailers.sql` lines 610–632.
- Impact: anyone can inflate `views_count` and `youtube_clicks_count` without limit. No money moves through these counters, as far as this review found.
- Recommended fix: keep if the counters are analytics-only. If anything pays out on these counts, require authentication and add rate limiting.

### F3 — LOW: Paystack webhook builds a PostgREST `.or()` filter by string interpolation

- Source: `src/app/api/webhooks/paystack/route.ts`, the `.or(...)` lookup that interpolates `event.provider_reference` into the filter string.
- Impact: not exploitable without the Paystack secret, because the signature is checked first. A reference containing `,` or `)` would still change the filter's meaning.
- Recommended fix: replace with two separate `.eq(...)` queries (one for `provider_reference`, one for `internal_reference`) or validate the reference format before use.

### F4 — UNVERIFIED (needs live database check): `coin_listings` delete from the client

- Source: `src/components/dashboard/RoleToolsWorkbench.tsx` line 91 deletes `coin_listings` directly from the browser client.
- No migration in `supabase/migrations` creates `coin_listings`, enables RLS on it, or grants or revokes its privileges. The live policies therefore cannot be confirmed from the repo.
- Impact if the live policy is permissive: any signed-in user could delete any listing.
- Next step: confirm the live policies and grants with a read-only query (`pg_policies` and `information_schema.role_table_grants` for `coin_listings`). Until then, treat as unverified. The delete should also move behind a server RPC with an owner check.

## Not verified

- Live database: no read-only checks were run against the live project, so RLS policies, grants and function ACLs are inferred from migrations only.
- Full bodies of member-owned RPCs were not read line by line.
- UI-only role gates in the 50 finance and admin components were not compared against each server-side check beyond the RPC list above.

## Action required from the owner

- Rotate the Supabase database password. A plaintext connection string containing the password was posted in the chat on 2026-12-09 and should be treated as exposed. The review did not use or store it.
- Decide on F1 and F4 before any migration. Both need an independent review under the mandatory-review rule.

## Remediation status (2026-12-09)

| Item | Status | Evidence |
| --- | --- | --- |
| TRUNCATE for anon and authenticated on all `public` tables | Closed | Migration `20261244_trc_finance_privilege_hardening.sql` (PR #57). Live check: 0 TRUNCATE grants for anon or authenticated. |
| Direct INSERT/UPDATE/DELETE for anon and authenticated on 27 ledger, settlement, raffle, trader and gift tables | Closed | Same migration. Live check: anon has no INSERT on `trc_coin_entries`. All 47 functions that write these tables are `SECURITY DEFINER`; there are no `SECURITY INVOKER` writers. |
| F1: anon EXECUTE on `sweep_expired_coin_subscriptions()` | Closed | Migration `20261245_trc_sweep_subscriptions_not_anon.sql` (PR #58). The pg_cron job runs as the owner. The dashboard calls it only after an authenticated check. |
| F4: client delete on `coin_listings` | Partly verified | Live RLS is enabled, with owner-or-admin UPDATE and DELETE policies. Client write grants on `coin_listings` are intentionally kept, because the marketplace writes listings from the client. A server RPC is still the preferred long-term design. |
| F2: anon EXECUTE on `record_trailer_engagement()` | Closed (2026-12-09) | Owner decision: keep anonymous counting, add a per-trailer cap of 1000 view and 1000 youtube_click events per hour. Migration `20261250_trailer_engagement_hourly_cap.sql` (PR [#73](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/73)) applied live after independent review (APPROVE). Limit: caps inflation per trailer per hour; does not stop spreading traffic across many trailers. |
| F3: PostgREST `.or()` string interpolation in the Paystack webhook | Closed | PR #60 replaces the filter with two parameterised `.eq()` lookups. Independent security review: APPROVE. Signature verification still runs first. |
| Rotate the Supabase database password | Owner action | The password was posted in chat. It must be rotated by the owner. |
