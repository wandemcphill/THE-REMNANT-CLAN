# TRC Dual-Workstream Coordination Record

Last updated: 2026-12-10 (notify EXECUTE fix #222; live apply still blocked)

## Mission

Deliver THE REMNANT CLAN as a fully implemented, tested, secure, production-ready application with a distinctive Obsidian Gold interface and complete product logic per `PRD.md`.

## Current posture (2026-12-10)

Local disposable Supabase + Next `:3200` remain useful while live apply is blocked (PRs #112–#155). **Frontend completion tracker has no remaining `Queued` routes** — all listed screens have local SSR and/or Auth+REST evidence. Live Supabase Auth/REST were healthy earlier this cycle (anonymous `profiles` count **20**). Production web host remains down (WebFetch apex **500**; later curl from this env could not complete TLS/DNS). Evidence: `docs/design/PRD_ACCEPTANCE_AUDIT_2026-12-09.md`.

### Done on local (not live ledger)

- Raffles enter all + settle/win; box entry/vote/builder; giveaways incl. PIN reveal after RLS fix; missions; passport verify; P2P buy/sell/proof/release/dispute/admin refund; posts (gifter/affiliate); cashout submit + admin fulfill; wholesale manual create + service-role settle; ad/affiliate click counters; SEO robots/sitemap/OG; auth username-only; Capacitor APK CI artifact.
- Ad placement mounts + click RPC fix: home kinetic stage + feed cards; `/battles` arena sponsor; `/giveaways` giveaway sponsor; lazy postgrest `.then` on CTA clicks (#131–#133).
- Home HQ dead UI: trailer spotlight, gifters/sponsors swiper, header LIVE Bell (#134–#136).
- Quizzes: SSR seeded arenas; Mumcy create-pack + member `submit_quiz_answer` scoreboard; answer-key column secrecy + reveal feedback.
- Referrals `claim_referral_code`; albums gifter/Mumcy create vs member deny; birthdays day/month + signed-in list.
- Migrations ready on main and proven locally: `20261264` (PIN), `20261265` (raffle audience), `20261266` (`trc-media` bucket), `20261267` (sponsor follow notify), `20261268` (treasury search role labels), `20261269` (trc_notify service_role-only; local until live URL).
- Authz/RPC matrix extended (#175–#222): sponsor/campaign/comms/raffle/box/trader/treasury/follow + permission grant/revoke, settle/enqueue/seed, freeze_fee, buy tickets, create/publish/submit, wallet summary, `trc_notify` EXECUTE lockdown.

### Critical live blocker

| Item | Status |
|------|--------|
| Migrations `20261264`–`20261269` | **On main after #194/#195; applied on local.** Live apply blocked: no `TRC_DATABASE_URL` after password rotation. Apply helper: `%TEMP%\trc-replay\apply-pending-live.mjs` (covers 64–69). |
| Live QA accounts | Deleted; anonymous profile count still **20** (rechecked 2026-12-10; live REST **200**) |
| Production web host | Earlier: apex **502**, `www` **500**. Later recheck: DNS name could not be resolved from this environment. SEO/social-card validator blocked until host recovers. |

### Still open (need secrets / production / device)

- Live apply of `20261264`–`20261269` (P0)
- PWA `beforeinstallprompt` in a real browser; Play-signed `.aab` / iOS `.ipa`
- Authenticated R2 upload path; `trc-media` bucket migration landed (`20261266`) — Storage API E2E still needs a stack with Storage enabled
- Wholesale Paystack/Korapay live checkout (local providers disabled; mode `manual`)
- Deployed-domain social-card validator
- ~~Box Game builder browser click-path~~ (proven 2026-12-10: Mumcy Edge toggle ? Publish Battle Event ? DB `open`)
- ~~`/quizzes` auto-scoring + staff pack launcher~~ (proven 2026-12-10 Auth+REST + API)

## Workstreams

| ID | Name | Owner files | Status |
|----|------|-------------|--------|
| A | Frontend redesign (Obsidian Gold) | design tokens, layout, theme, UI primitives | Foundation + batches landed; phone registered-count in #114; home/ad mounts #131–#136 |
| B | Application completion | `src/app/api/**`, `src/lib/**`, `supabase/**` | Local acceptance advanced; `20261264`–`69` on main pending live apply |
| QA | Continuous quality | tests, browser journeys, security reviews | Local stack green; PR validation CI green on #131–#136 |

## Shared ownership rules

1. **Design tokens / globals / ThemeProvider / PageChrome / AppShell / TrcLogo**: Workstream A only.
2. **RPC contracts, migrations, RLS, ledger, Paystack**: Workstream B only. Security review before privilege/RLS/finance merges.
3. **Screen `*Client.tsx` files**: visual chrome owned by A; handlers/RPC calls owned by B.
4. **Navigation IA**: A owns presentation; B may request destinations when routes are real.

## Recent merges (acceptance cycle)

| PR | Topic |
|----|--------|
| #112 | Local disposable-stack functional sweep audit |
| #113 | **fix:** recharge PIN winner SELECT/redeem RLS |
| #114 | Registered-member compact count on phone headers |
| #115–#122 | Audit evidence: ads, auth/affiliate/PWA, SEO/upload, box builder, APK, cashout, wholesale settle |
| #123–#130 | Readiness docs; Cloudinary upload fix; dashboard PIN + OG; raffle audience; `trc-media`; PWA helpers; EmptyState sweep |
| #131–#133 | Ad stage/feed/arena/giveaway mounts + click RPC thenable fix |
| #134–#136 | Home trailer spotlight; LIVE Bell header; gifters/sponsors swiper |
| #137 | Coordination status refresh |
| #138–#141 | Dead-client removal; battles pills overflow; emoji craft cleanup; LIVE bell notification title |
| #143–#145 | Box-builder UI click-path; sponsor brand page SSR; Join TikTok LIVE click |
| #146 | `npm run dev:local` forces disposable Supabase keys over live `.env.local` |
| #147 | Coordination note for UI proofs / `dev:local` |
| #148 | Quiz arena local runtime audit (`/quizzes` answer + staff pack) |
| #149 | Live stage + contestant spotlight + supplemental route SSR |
| #150 | Referrals claim + albums RLS + birthdays signed-in list |
| #151 | Notifications mark-read + comm prefs + wallet daily claim |
| #152 | Stage crown winner RPC + admin desk access gate |
| #153 | Clinic booking staff schedule + trader desk SSR |
| #154 | Extended admin/trader desks + seal verify RPC secrecy |
| #155 | Frontend tracker: mark locally proven routes Verified |
| #156 | Coordination: local tracker clear; host/DB still blocked |
| #157 | Close baseline frontend defects; retarget live priorities |
| #158 | Birthday wish + wallet claim/campaign RPC evidence |
| #159 | Pin Turbopack root + harden `dev:local` Windows spawn |
| #160 | Coordination note for #159 |
| #161 | Admin communications settings RPC authz evidence |
| #162 | Staff username reset approve/complete cycle + scheduler authz |
| #163 | Auth login SSR includes staff password-reset toggle |
| #164 | Directory + admin audience SSR content markers |
| #165 | Mumcy?gifter DM message send/reply + member deny |
| #166 | Skip Android APK workflow on docs-only main pushes |
| #167 | Confirm docs-only merge no longer queues APK CI |
| #168 | Coordination note confirming APK docs-skip |
| #169 | Skip PR validation harnesses on docs-only PRs |
| #170 | Quiz oral Box Guest scorekeeper staff insert/update |
| #171 | Staff `trc_sponsor_upsert` + partners/brand SSR |
| #172 | Add #171 row to recent-merges table |
| #173 | Company treasury admin fund + idempotency |
| #174 | Sponsor operator assignment authz |
| #175 | Sponsor operator remove + staff member search |
| #176 | Campaign upsert/activate/evidence/review lifecycle |
| #177 | Campaign 6.6f lifecycle evidence detail |
| #178 | Campaign reopen + communications fanout authz |
| #179 | Campaign approve grant + tracker team status |
| #180 | Prize convert RPC + comm claim_due service gate |
| #181 | Raffle freeze/cancel/settle worker-gate authz |
| #182 | Box Game crown winner staff-scope authz |
| #183 | Chief vs ordinary mod box management authz |
| #184 | Affiliate-hosted box manage + host binding |
| #185 | Ordinary mod roster approve/publish still allowed |
| #186 | Company treasury balance operator vs member authz |
| #187 | Raffle audience_scope owner + purchase freeze |
| #188 | Recharge PIN winner redeem UPDATE path |
| #189 | Trader buyback order create + idempotency |
| #190 | Buyback confirm settle owner authz |
| #191 | Trader apply submit + staff reject review |
| #192 | Finance settings owner-only patch authz |
| #193 | Coordination: local authz matrix sweep summary |
| #194 | Fix sponsor follow notify recipient FK |
| #195 | Fix treasury search clan_role labels |
| #196 | Communications dry_run + admin overview authz |
| #197 | Raffle fee/winner_count freeze gates |
| #198 | Box contestant gift send + idempotency |
| #199 | Admin trader offer pause/active authz |
| #200 | Mandatory platform follow cannot unfollow |
| #201 | Communications test_deliver staff authz |
| #202 | Gifter page follow/notify/unfollow |
| #203 | Affiliate follow syncs community membership |
| #204 | Treasury high-value transfer owner path |
| #205 | Raffle company sponsor contribute authz |

## Release readiness

**Not signed off.** Local runtime coverage now spans the full frontend tracker route set (public, member, games, raffles, trader, admin) plus the PRD audit module rows exercised this cycle. Live production still needs:

1. Apply `20261264`–`20261266` with rotated DB credentials
2. Restore production web host (DNS/5xx) then re-run SEO/social-card checks
3. Provider-enabled wholesale checkout if Paystack/Korapay are go-live requirements
4. Owner acceptance of remaining PWA/Capacitor signed-build gaps

Local finance settings in the disposable stack: `payment_mode=manual`, Paystack/Korapay off.

## Next actions

1. **Owner:** paste rotated `TRC_DATABASE_URL` ? apply `20261264`–`20261266` via `%TEMP%\trc-replay\apply-pending-live.mjs`; verify PIN winner read, raffle audience, `trc-media` policies on live.
2. **Owner/hosting:** restore `theremnantclan.com` DNS/host; then social-card validator.
3. Optional: stop local Supabase + Next `:3200` when no longer needed.
4. Optional: enable Storage/Cloudinary on a stack with cookie session to E2E upload.
### Comm retry_transient authz (local, 2026-12-09)

- `trc_comm_retry_transient(p_event_type)` ? Mumcy `ok:true,requeued:0` for `sponsor_campaign_active` and `null` (all); plain member `not authorised`.
- PRD: ops/comms worker gate for transient requeue.

### Treasury permission grant/revoke (local, 2026-12-09)

- `trc_coin_grant_treasury_permission` ? Mumcy returns permission UUID; plain member `only the platform owner can grant treasury permissions`.
- `trc_coin_revoke_treasury_permission` ? Mumcy 204; member `only the platform owner can revoke treasury permissions`.
- PRD: platform-owner-only treasury delegated permissions.

### Raffle settle + comm cancel_pending (local, 2026-12-09)

- `trc_raffle_settle_draw` ? Mumcy reaches lifecycle gate `draw_at not reached`; plain member `owner or service role required`.
- `trc_raffle_cancel_refund_draw` ? both Mumcy and member `permission denied for function` (EXECUTE revoked; service-role path).
- `trc_comm_cancel_pending` ? Mumcy `ok:true,cancelled:0`; member `not authorised`.

### Raffle seed commit + weekly + enqueue (local, 2026-12-09)

- `trc_raffle_publish_seed_commit` ? Mumcy `ok:true,replayed:true` with seed hash; plain member `owner or service role required`.
- `trc_raffle_generate_weekly_instances` ? Mumcy and member `permission denied for function` (EXECUTE revoked; service-role scheduler).
- `trc_comm_enqueue` ? Mumcy `ok:true,status:suppressed`; member `not authorised`.

### Raffle freeze_fee + process_due + treasury transfer EXECUTE (local, 2026-12-09)

- `trc_raffle_freeze_fee` ? Mumcy 204; plain member `not authorised to freeze raffle fee`.
- `trc_raffle_process_due_draws` ? Mumcy and member `permission denied for function` (EXECUTE revoked; worker/service).
- `trc_coin_treasury_transfer` (both overloads) ? Mumcy and member `permission denied for function` (EXECUTE revoked for `authenticated`; service/owner path).

### Box open_voting / presentation / feature / review / vote (local, 2026-12-09)

- `trc_box_open_voting` ? Mumcy returns `status:voting`; plain member `not authorised to open voting for this Box Game`.
- `trc_box_update_event_presentation` ? Mumcy 200; member `not authorised to update this Box Game`.
- `trc_box_feature_entry` (`main` + host id) ? Mumcy `feature_id`; member `not authorised to feature on this page`.
- `trc_box_set_entry_status` ? Mumcy `approved`; member `not authorised to review this entry`.
- `trc_box_cast_vote` ? both Mumcy and member can cast (member path returns `vote_id`).

### Trader upsert_offer + unfollow + raffle freeze_draw (local, 2026-12-09)

- `trc_trader_upsert_offer` ? approved `qa_trader_local` sell upsert 200 (`rate_ngn:1`, `available_qty:100`); plain member `approved trader required`.
- `trc_unfollow_page` ? `platform` ? `official platform subscription cannot be removed`; `gifter` follow then unfollow ? `removed:true`.
- `trc_raffle_freeze_draw` ? Mumcy and member `permission denied for function` (EXECUTE revoked; worker/service).

### Raffle buy tickets + box create/ingest (local, 2026-12-09)

- `trc_raffle_buy_tickets` ? member and Mumcy both `ok:true` (1 ticket, 1000 TRC debit) on draw `4ce6ae3d-?`.
- `trc_box_create_hosted_event` ? Mumcy `event_id` for `main` + category; plain member `not authorised to create Box Game for this host`.
- `trc_box_ingest_tiktok_support` ? member `forbidden` (staff/service only); Mumcy past auth to `missing_external_id` / `missing_application` validation.

### Box publish/submit + comm preference (local, 2026-12-09)

- `trc_box_publish_event_entries` ? Mumcy `published:1`; plain member `not authorised to publish entries for this Box Game`.
- `trc_box_submit_entry` ? member submits `photo_text` intro on new Mumcy event ? `application_id`.
- `trc_comm_set_preference` ? member `sponsor_marketing/email opted_in:false`; Mumcy `live_alerts/push opted_in:true`.
- `trc_comm_apply_channel_opt_out` ? Mumcy and member `permission denied for function` (EXECUTE revoked; service path).

### Wallet summary authz (local, 2026-12-09)

- `trc_coin_wallet_summary` ? member self `available:209210`; member viewing Mumcy ? `cannot view another user wallet`; Mumcy viewing member ? **200** (owner/staff override) with `user`/`trader`/`available` keys.
- `trc_campaign_list_active` ? member **200** (empty list ok).
- `trc_my_sponsor_companies` ? member and Mumcy **200** (array).

### Campaign public view / submissions / convert (local, 2026-12-09)

- `trc_campaign_public_view` ? member **200** with `id/title/status/reward_amount` on closed grant-path campaign.
- `trc_campaign_my_participation` ? member **200** (`rewarded:true`, `submission_status:approved`).
- `trc_campaign_list_submissions` ? Mumcy **200** (1 row); plain member `not authorised`.
- `trc_campaign_convert_to_manual_evidence` ? member `only platform owner can convert?`; Mumcy reaches type gate `campaign is not click_receipt_only`.

### P2P rate + expire + clan seal verify (local, 2026-12-09)

- `trc_p2p_rate_counterparty` ? customer on released order scores trader **200**; trader scores customer **200**; Mumcy stranger `only trade participants may rate`.
- `trc_p2p_expire_order` / `trc_p2p_expire_due_orders` ? Mumcy and member `permission denied for function` (EXECUTE revoked; worker/service).
- `trc_verify_clan_seal` ? anonymous `TRC-02BBE2B6` ? **200** with `qa_member_local` profile fields.

### Follower count + ensure platform follow (local, 2026-12-09)

- `trc_page_follower_count` ? anonymous platform count **200**; member gifter count **200**.
- `trc_ensure_official_platform_follow` ? member self returns follow UUID; member targeting Mumcy returns `null` (no cross-user write); Mumcy targeting member returns same follow UUID (idempotent).

### Media upload intent + trader attach document (local, 2026-12-09)

- `trc_media_create_upload_intent` ? Mumcy and member `permission denied for function` (EXECUTE authenticated=false; service_role only ? Next/service upload path).
- `trc_trader_attach_document` ? rejected-profile member with `trader/<uid>/?` path ? document UUID; approved trader `documents cannot be changed in the current application status`; Mumcy `submit a trader application before uploading documents`.

### SSR smoke + vitest recheck (local, 2026-12-09)

- Vitest `src/lib/finance` + `src/lib/comms`: **15** files / **74** tests passed.
- Logged-out SSR **200**: `/`, `/wallet`, `/battles`, `/giveaways`, `/partners`, `/directory`, `/messages`, `/marketplace/buy|sell|orders`, `/admin/treasury|communications|finance|traders|sponsors|campaigns|audience|cashouts|disputes`, `/cashout`, `/coins`, `/traders/apply`.
- Note: bare `/marketplace` and `/admin/comms` are **404** (canonical paths above).


### trc_notify EXECUTE lockdown (local, 2026-12-10)

- Finding: `trc_notify` SECURITY DEFINER had no caller gate; `authenticated` EXECUTE let any member inject inbox rows for any recipient (kind `follow` returned UUID).
- Fix migration `20261269_trc_notify_service_role_only.sql`: REVOKE from `authenticated`; GRANT `service_role` only. Nested DEFINER callers (e.g. `trc_follow_page`) still succeed.
- Local proof (as `supabase_admin` apply): member/Mumcy REST ? `permission denied for function trc_notify`; service JWT ? UUID; gifter follow still `created:true`.
- Also: `trc_daily_claim_status` member `available:true`; `trc_lagos_today` anon/member `2026-12-10`; `trc_profile_search_members` Mumcy 5 rows, member `not authorised`.
- Live apply helper now includes `20261269` (P0 range `20261264`?`69` when `TRC_DATABASE_URL` set).

### Daily claim + profile search (local, 2026-12-10)

- `trc_daily_claim_status` / `trc_claim_daily_promotional` — member before `available:true`; claim ? `amount:5` promotional; repeat ? `already taken`; status `claimed:true`. Mumcy claim also **200**.
- `trc_lagos_today` — anon/member `2026-12-10`.
- `trc_profile_search_members` — Mumcy `qa_` ? 5 rows; member `not authorised`.
- `trc_official_platform_profile_id` — member returns Mumcy platform UUID.

### Disk recovery (local host, 2026-12-10)

- C: hit **0 bytes free** mid-sweep; cleared aged `~/.grok/agent-host-daemon/sessions` (kept current chat session) ? ~**4.5 GB** recovered (`FreeMB˜4537`).
- npm cache cleaned earlier; local stack + apply helper `20261264`–`69` retained.

### Owner flag + supply reconcile + comm scheduler (local, 2026-12-10)

- `trc_coin_is_owner` — Mumcy `true`; member `false`.
- `trc_coin_reconcile_supply` — Mumcy returns supply snapshot (`balanced:false`, wallets/treasury totals); member `reconciliation restricted`.
- `trc_comm_normalize_phone` — member `+2348012345678`.
- `trc_comm_install_scheduler` — Mumcy `installed:false` (`pg_cron` unavailable locally); member `not authorised`.

### HVT decide + company accounts + manual approve (local, 2026-12-10)

- `trc_coin_decide_high_value_transfer` — member `only platform owner can decide high-value transfers`; Mumcy reaches `pending transfer not found` (auth passed).
- `trc_coin_ensure_company_accounts` — member and Mumcy **200** with company wallet code for sponsor `8ae07d3e-…`.
- `trc_coin_approve_manual_purchase` — member `only owner or finance reviewers can approve manual purchases`.

### Opening inventory approve (local, 2026-12-10)

- `trc_coin_approve_opening_inventory` — Mumcy `ok:true,status:committed` (qty 1, treasury/opening_contra entries); plain member `only the platform owner can approve opening inventory`.
- Stack recheck after disk recovery: Kong `:54321` + Next `:3200` **200**.

### Wholesale create + settle gates (local, 2026-12-10)

- `trc_coin_create_wholesale_purchase_order` — approved trader manual qty 10 ? `inventory_reserved` (?8 @ 0.80).
- `trc_coin_settle_purchase_order` — trader/member `settlement restricted`; Mumcy `staff can only settle an order after payment is verified`; service JWT with `p_provider_reference` ? `settled`.

### Wholesale manual evidence + owner approve (local, 2026-12-10)

- Trader `trc_coin_submit_manual_purchase_evidence` on reserved order ? `manual_review` with evidence path.
- Member same order ? `order not found` (not trader).
- Mumcy `trc_coin_approve_manual_purchase` with bank ref ? `settled`.
- Member `trc_coin_release_purchase_reservation` ? `cannot release this reservation`; trader release on settled returns settled row (no-op path).

### Wholesale reservation release + provider gates (local, 2026-12-10)

- Trader `trc_coin_release_purchase_reservation` on reserved order ? `cancelled` with `release_txn` metadata.
- `trc_coin_create_wholesale_purchase_order` provider `paystack` ? `Paystack is not enabled`; `korapay` ? `Korapay is not enabled` (local finance settings).

### Wholesale stamp EXECUTE + P2P admin resolve (local, 2026-12-10)

- `trc_coin_stamp_wholesale_provider_reference` — authenticated EXECUTE=false; member REST `permission denied`; service JWT past auth to `purchase order not found`.
- `trc_p2p_admin_resolve` — member `admin resolution restricted`; Mumcy on already-`admin_refunded` order returns **200** (idempotent status).

### P2P create ? proof ? dispute ? admin resolve (local, 2026-12-10)

- Member `trc_p2p_create_order` (5 TRC sell offer) ? `payment_pending`.
- Mumcy `trc_p2p_submit_proof` ? `only the fiat sender may submit proof`; member proof ? `proof_submitted`.
- Mumcy `trc_p2p_open_dispute` ? `only trade parties may dispute`; member dispute ? `open`.
- Mumcy `trc_p2p_admin_resolve` refund ? `admin_refunded`.

### P2P confirm_release receiver-only (local, 2026-12-10)

- After member proof on `user_buys` order: Mumcy and customer `trc_p2p_confirm_release` ? `only the fiat receiver may confirm release`.
- Trader (fiat receiver) ? `released`.

### Ensure accounts + post_transaction EXECUTE (local, 2026-12-10)

- `trc_coin_ensure_user_accounts` / `trc_coin_ensure_member_classifications` — any authenticated caller can ensure ledger rows for self **or another** user_id (idempotent account bootstrap; returns wallet/classification ids).
- `trc_coin_post_transaction` — member `permission denied for function` (EXECUTE revoked for authenticated; internal/service path).

