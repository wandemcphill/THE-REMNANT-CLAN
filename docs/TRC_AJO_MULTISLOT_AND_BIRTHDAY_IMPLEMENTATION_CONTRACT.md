# TRC Ajo multi-slot and deterministic flexibility implementation contract

Status: implementation contract / not production-ready. This document does not authorize enabling Ajo real-value transactions.

## Product invariants
1. A cycle's capacity is a count of funded slots, not distinct account holders.
2. A verified TRC account may own multiple slots in the same cycle. Each slot is independently funded with its own reservation, contribution obligations, payout entitlement, and audit trail.
3. KYC is performed once per distinct account, but eligibility is checked for every distinct owner represented in the cycle before the cycle locks.
4. The original allocation is generated automatically only after all target slots are funded and every distinct slot owner is verified.
5. The immutable allocation proof commits to slot IDs and owner IDs. Never shuffle or key the allocation by user ID alone.
6. Preserve existing member-to-member turn swaps, multi-way swaps, coin incentives/swaps, payout sharing, and voluntary payout deferrals. These are intentional member-controlled flexibility features.
7. Initial allocation and later adjustments are separate records. Swaps, deferrals and sharing must never rewrite or erase the original allocation proof.
8. No admin or moderator may silently change a turn or beneficiary. Require existing consent/approval rules, validate affected participants, and preserve an append-only audit trail.
9. Every debit and payout uses the existing TRC ledger and Ordinary TRC Coin only. Promotional balances are ineligible. Every operation must be idempotent and atomic.
10. Do not activate live financials until acceptance tests pass and a human explicitly approves production enablement.

## Database work required
Use a new forward-only migration. Do not edit historical migrations or delete financial history.
- Treat the existing ajo_room_members.id as the stable slot identity, or introduce an explicit slot_id; choose one model consistently.
- Remove the (cycle_id,user_id) uniqueness restriction only after every dependent query and function is slot-aware.
- Add a slot/member reference to ajo_payout_rotations, ajo_contribution_obligations, and ajo_payout_schedules.
- Replace obligation uniqueness on (cycle_id,round_number,user_id) with (cycle_id,round_number,slot_id).
- Replace payout uniqueness that assumes one user per turn with slot-based uniqueness. Do not allow two slots to collide on one slot turn.
- Make seat reservation and membership linkage explicit so retries cannot create duplicate funded slots.
- Rework private.ajo_lock_cycle_internal to collect reserved slot IDs, validate distinct owners, commit canonical (slot_id,owner_user_id) pairs, shuffle slot IDs, and create one payout entitlement plus all obligations per slot.
- Rework trc_ajo_join_reserve_seat so one account can reserve another slot in the same cycle, with a unique idempotency key and independent Ordinary TRC Coin hold per slot. Enforce capacity under the existing row lock.
- Rework collection, default/recovery, cancellation/refund, payout release, trust metrics, and worker queries to use slot IDs. A default on one slot must not mark another slot of the same owner paid or defaulted.
- Verify payout sharing and deferral functions address the intended slot entitlement, not an ambiguous user-level row.
- Keep RLS, service-role checks, row locks, and ledger account validation. Never trust client-supplied actor IDs.

## Application work required
- Joining a cycle creates a new slot each time; show the user's slot count and per-slot obligations.
- Do not show already-in-cycle merely because the account already owns a slot.
- Room capacity, progress, and lock readiness count slots.
- Public room detail shows slot owner, original turn, current recipient after approved arrangements, contribution status, payout amount, and due date, without exposing private KYC data.
- Show the original rotation separately from the adjusted schedule.
- Support multiple payouts to one account, including multiple slot entitlements due on the same calendar date when permitted.
- Keep voluntary swaps, coin incentives, payout sharing and deferrals in existing user journeys. Add explicit slot selection wherever an account owns multiple slots.

## Schedule and payout automation
- Use Africa/Lagos calendar dates for public due dates and payout windows.
- Target payout release within 00:00–03:00 Africa/Lagos on the due date, with retries and alerting. Never claim success if ledger/provider rejects a transfer.
- Worker processing must be idempotent, lock-safe, observable, and reconcile escrow, contributions, fee, and beneficiary payout.
- Confirm the existing GitHub Actions schedule and/or database cron invokes both collection and due payout release. Avoid overlapping schedulers without a single-run/lease strategy.
- Preserve existing fee settings and disclose the fee in room previews and payout breakdowns.

## Birthday hosting lane
Implement separately, reusing TRC member identity and gift ledger infrastructure.
- Admins/moderators can create, edit, schedule, pause, and cancel birthday posts for a selected TRC member.
- A scheduled record stores celebrant member ID, birthday month/day, publication year or recurrence rule, media references, caption, author, status, and timestamps. Enforce uniqueness per celebrant/date/year.
- Support photo/video upload through existing secure media storage. Allow replacement/removal before publication and authorised edits after publication.
- A worker publishes scheduled posts automatically on the birthday in Africa/Lagos, even if no moderator is online. Retries must not create duplicates.
- Each post tags/links the celebrant's TRC membership. Public UI shows birthday post, member wishes, and gift action.
- Gift requests bind beneficiary to the tagged celebrant on the server. Never route birthday gifts to the admin/moderator/post author.
- Reuse the active standard member-gift programme and verify its actual live split before displaying percentages. Do not assume 70/30 without checking the database. Credit the celebrant wallet according to the configured programme and record platform share separately.
- Do not reveal full date of birth or private profile data publicly. Support date-only birthdays and consent/visibility controls.

## Acceptance tests (must run)
### Ajo
- One account reserves 2+ slots in one cycle; capacity counts every slot.
- Distinct slots owned by one account produce distinct deterministic rotation positions and independently verifiable proofs.
- Duplicate idempotency key returns the original reservation and never debits twice.
- Two concurrent reservations at the last available slot cannot overfill the cycle.
- Cycle cannot lock with any unverified distinct owner.
- Each slot receives its own per-round obligations and payout entitlement.
- One owner's slot default does not mutate their other slot's financial state.
- Swap requires all required parties' consent; multi-way swap conflict detection remains correct.
- Coin incentive, payout sharing and deferral remain functional and slot-specific.
- Original allocation proof remains verifiable after approved overlays; overlay audit history is immutable.
- Payout cannot release while any slot obligation in that payout period is unpaid.
- Duplicate worker runs cannot double collect or double pay.
- Ordinary TRC Coin only; promotional coin cannot fund reservations or contributions.
- Legacy single-slot cycles and existing financial history remain readable and reconcilable.

### Birthday
- Admin/moderator can schedule and edit a member birthday post and media.
- Worker publishes on correct Africa/Lagos date, with retries producing one post only.
- Celebrant tag/member link is correct.
- Gift beneficiary is always tagged celebrant; moderator/admin wallet is never beneficiary.
- Gift ledger split follows active standard member-gift configuration.
- Unauthorised users cannot create, edit, publish, or redirect scheduled posts.

## Delivery requirements
- Audit current code paths and live schema before editing.
- Implement in a feature branch with additive migrations, application code, worker/scheduler, UI, and tests.
- Run typecheck, lint, all Ajo and birthday tests, migration upgrade on isolated Postgres, and concurrency/ledger integration tests.
- Provide test logs and migration rollback/recovery plan.
- Open a draft PR if any acceptance item is incomplete. Do not merge or enable live financials until all acceptance criteria and human approval are satisfied.

## Verified implementation audit — 2027-01-02

The following are confirmed by inspecting the current feature branch and read-only metadata/function definitions in the connected TRC Supabase project. These findings supersede any assumptions that the earlier contract checklist may have left implicit.

### Ajo schema and RPC blockers

- Live schema confirms `ajo_room_members` has UNIQUE `(cycle_id,user_id)`; `ajo_seat_reservations` has a partial unique index on `(cycle_id,user_id)` for active reservations; `ajo_contribution_obligations` has UNIQUE `(cycle_id,round_number,user_id)`; `ajo_payout_rotations` has UNIQUE `(cycle_id,user_id)`; and `ajo_payout_schedules` has UNIQUE `(cycle_id,round_number)`.
- The existing `private.ajo_lock_cycle_internal` aggregates only `user_id`, shuffles account IDs, and creates member-level rotation, obligations and payout schedules. It currently does not perform the required distinct-owner verification gate within the locking transaction. This must be replaced with slot-ID allocation and server-side verification checks before any cycle status transition.
- The existing `public.trc_ajo_join_reserve_seat` rejects an account already represented in the cycle, counts member rows, and inserts one reservation and one membership without a stable reservation-to-slot foreign key. It must accept repeat slots with unique idempotency keys, lock capacity, and persist an explicit reservation-to-membership slot link.
- The existing `public.trc_ajo_collect_obligation` resolves recurring-debit consent by `(cycle_id,user_id)`, which becomes ambiguous for multiple slots. The existing payout release function updates all memberships for a recipient account and uses a single cycle/round payout schedule. Both must be made slot-aware.
- Application code independently blocks repeat participation in `AjoService.expressInterest` by setting `alreadyMemberInCycle` when any active membership has the same user ID. The store interface, Supabase store mappers, obligation/schedule types and UI must carry slot IDs and selected slot identity end-to-end.
- Existing rotation proof must be migrated compatibly: legacy cycles retain their current user-ID proof and financial history; new cycles use slot IDs and a versioned algorithm. Never rewrite historical proof rows.

### Worker and scheduler audit

- `src/app/api/ajo/process-due/route.ts` invokes only `runAjoCollectionSweep`.
- `src/lib/ajo/worker.ts` currently collects due obligations and records readiness counts. It does not enumerate due payout schedules or invoke `releasePayoutAtomic`.
- The repository workflow `.github/workflows/trc-ajo-sweep.yml` runs every 15 minutes and calls only `POST /api/ajo/process-due`; it is a collection/readiness scheduler, not a payout-release scheduler.
- The connected production `cron.job` metadata currently contains no Ajo job. Do not assume the GitHub workflow secrets are configured or that an Ajo database cron exists. Deployment verification must explicitly test the configured scheduler, endpoint response, payout sweep, single-run lease/overlap control, and failure alerting.
- Payout release must be idempotent and slot-entitlement-specific, and must only execute in the Africa/Lagos due-date window (00:00–03:00), with safe retries/reconciliation when a ledger post fails. Do not add a second overlapping scheduler without a shared lease.

### Birthday and gift audit

- The live database currently has `birthday_wishes` and `trc_list_birthday_profiles()`, but no dedicated birthday-post scheduling table, scheduled-media workflow, or birthday publishing worker was found in the inspected public schema.
- The existing birthday profile RPC exposes day/month only when the member's `privacy_settings.show_birthday` is true (or the caller is the profile owner). Scheduled celebrant posts must preserve this privacy model and must not reveal birth year.
- The active `standard_member_gift` programme was verified read-only in the connected project: `beneficiary_bps=7000`, `platform_bps=3000`, `host_bps=0`, and `host_share_authorised=false`. Therefore the active programme is currently 70% beneficiary / 30% platform / 0% host. The implementation must still read the active programme at transaction time rather than hardcode these values.
- The existing generic gift attribution guard accepts `profile`, `post`, `box_application`, `boxer`, `gifter`, and `sponsor` content types. A moderator-authored post cannot be used as the celebrant's own post attribution. Birthday gifting therefore needs a dedicated server-side path that derives the beneficiary from the scheduled birthday record and ignores/rejects any client-supplied recipient override. The moderator, admin, or post author must never become the beneficiary by default.
- No live Ajo or birthday schema changes were made during this audit. Production Ajo real-value financials remain disabled.

### Required delivery order

1. Complete dependency inventory for all functions/tables that read or mutate memberships, obligations, rotations, payouts, swaps, deferrals, rescues, renewals and trust metrics.
2. Design a forward-only slot migration with a safe legacy-cycle compatibility path and explicit reservation-to-slot identity.
3. Implement and test slot-aware join, lock/verification, collection, payout release, default/recovery, cancellation/refund, and flexibility overlays as one financial unit.
4. Implement the combined worker with lease/overlap protection and Lagos payout window; verify the actual scheduler configuration separately.
5. Implement birthday scheduling, secure media handling, idempotent Lagos publication, celebrant tagging, and a dedicated celebrant-bound gift RPC using the active standard gift programme.
6. Run isolated migration upgrade, typecheck, lint, all relevant unit/integration tests, concurrency tests, ledger idempotency tests, and worker retry tests. Only then update the draft PR's readiness state; never activate production live financials without explicit human approval.


### Additional critical financial findings — flexibility and payout correctness

A second pass over the live function bodies found that slot-awareness must include every existing flexibility workflow, not just the initial rotation:

- `trc_ajo_accept_deferral` selects requester and volunteer memberships by `(cycle_id,user_id)`, updates every matching member row, deletes rotation entries by round, and rewrites the round schedule by account ID. With repeat slots, this could move the wrong slot or multiple slots. Deferral requests therefore need explicit requester slot ID and volunteer slot ID; acceptance must update exactly those slots and their schedule entitlements.
- `trc_ajo_execute_swap` and `trc_ajo_execute_multiway_swap` also use user IDs and round numbers as the identity of a turn. Convert their offer/leg records to slot IDs while retaining user IDs as the consenting account identities. Require explicit consent from the owner of every affected slot, including when one account owns both sides; never allow an account's single approval to silently authorize another account's slot unless the UI clearly asks for and records consent for each affected slot.
- `trc_ajo_accept_flex` stores allocations with `recipientUserId` only and locates schedules by cycle/round. Preserve account-level beneficiaries, but each allocation must reference the source slot/entitlement it is sharing from. Verify that the offer owner controls the source slot and that the partner has accepted the exact offer. Multiple allocations to the same account must remain separately auditable.
- `trc_ajo_execute_rescue_transfer` currently rejects an incoming account if that account already has any membership in the cycle. That check must become slot/capacity-aware so a member can acquire another slot while all account-level KYC and restriction checks still apply. Rescue transfer must move exactly one slot and its obligations/entitlements; it must not clone or reassign the account's other slots.
- `trc_ajo_cancel_reservation` finds an active reservation by `(cycle_id,user_id)`, and removes reserved membership rows by the same pair. It must cancel the exact reservation/slot selected by the caller and refund exactly that slot's hold, idempotently.

A further release defect must be corrected as part of this work:
- `trc_ajo_release_payout` currently marks `payout_received=true` for every membership row in the cycle whose `user_id` matches the schedule's primary recipient. That would mark all of a multi-slot member's seats paid after one slot's payout. Completion flags must be updated by slot entitlement, while account-level wallet crediting can still pay the same account more than once across distinct slots.
- The same payout function hardcodes a 3% fee instead of using the cycle's stored `service_fee_rate` (and validates allocations against the hardcoded result). The fee must be calculated from the immutable rate captured on that cycle, with a migration/backfill policy for legacy cycles, and tested for rounding and allocation-sum equality. Never silently change the agreed fee on an existing cycle.
- The completion path updates trust metrics by joining completed membership rows to `ajo_trust_metrics` on user ID. A user with multiple completed slots could be counted repeatedly in one cycle. Define and test the intended account-level metric semantics (one completed cycle per account per cycle, not one per slot unless explicitly designed otherwise).

The implementation contract and migration tests must include mixed-owner cycles, multiple slots owned by one account, two slots allocated to the same payout date, same-account swap/deferral scenarios, rescue into an account that already owns another slot, and repeated worker delivery.


### Exact unique-index inventory and multi-slot payout-date semantics

The live index definitions confirm these exact uniqueness rules:
- `ajo_room_members(cycle_id,user_id)` is unique; `ajo_room_members(cycle_id,assigned_turn)` is unique when assigned_turn is non-null.
- Active `ajo_seat_reservations(cycle_id,user_id)` is unique for PENDING_HOLD, FUNDED_HOLD and CONFIRMED_IN_CYCLE.
- `ajo_contribution_obligations(cycle_id,round_number,user_id)` is unique.
- `ajo_payout_rotations(cycle_id,user_id)` is unique and its primary key is `(cycle_id,turn_number)`.
- `ajo_payout_schedules(cycle_id,round_number)` is unique.

Do not simply drop these indexes. Replace them with explicit slot-aware keys after backfilling each legacy membership/reservation/obligation/rotation/schedule relationship to one immutable `slot_id`. Retain uniqueness of the account's *idempotency key* and ensure a single slot cannot be double-reserved, double-collected or double-paid.

Important product interpretation: the user requires both multiple slots per account and the ability to hold multiple stakes at one payout turn/date. Therefore do not assume one payout schedule row per round is sufficient. The data model must support multiple slot entitlements sharing the same round/date, with each entitlement independently attributable and paid. A robust design should separate:
- cycle contribution round/date (the common collection period),
- slot rotation assignment (slot-specific turn index and due payout date/round),
- payout entitlement (one row per slot per payout round, with recipient account, gross/net amount and status),
- payout release batch (idempotent ledger transaction for all eligible entitlements in a due-date batch, or individually idempotent entitlements if ledger architecture requires separate postings).

The invariant is: a payout batch for a due date may contain several slots owned by the same account or several different accounts; every slot's net entitlement is paid exactly once; all entitlements and fee calculations reconcile to the funded escrow; one paid slot never marks the owner's other slots paid. Display the combined total and itemized slot entitlements to the account holder and all cycle members.

The migration must also preserve the existing one-member/one-slot model for legacy locked cycles without re-randomizing them. Legacy schedules and rotations should be mapped to the original membership row ID as slot ID; newly created cycles use the slot-aware proof version. New schedule/entitlement tables may be safer than overloading legacy payout schedule uniqueness where batch release and historical reads must coexist.



### Application-to-database integration gap — 2027-01-02

The first slot-proof helper and its unit tests are currently isolated foundations; they are not yet wired into the production join/lock path. The source audit confirms:

- `generateVerifiableSlotRotation` and `verifySlotRotationProof` exist in `src/lib/ajo/rules.ts`, but `private.ajo_lock_cycle_internal` still aggregates and shuffles `ajo_room_members.user_id`, writes the legacy `trc-ajo-unbiased-fy-sha256-v2` algorithm, and returns `ordered_user_ids`. A new proof helper alone therefore does not make live cycles multi-slot capable.
- `AjoService.expressInterest` still computes `alreadyMemberInCycle` from any active membership with the same `userId`; `evaluateEntryQualification` still returns `ALREADY_MEMBER` with the explicit one-seat-per-member message. Both application gates must be revised together with the database RPC; changing only one layer would leave repeat-slot reservations blocked or permit inconsistent client-side eligibility.
- `IAjoStore.joinAndReserveSeatAtomic`, `SupabaseAjoStore.joinAndReserveSeatAtomic`, and the RPC parameter contract currently identify a join only by room and user, with no selected/created slot identity returned as a first-class domain object. The store and service contracts need to return the exact slot/member ID and reservation ID, and all follow-on operations must accept that slot identity where ambiguity exists.
- The existing SQL lock function creates one payout schedule per turn and one obligation per owner account per round. The existing worker/store API similarly releases by `(cycleId, periodIndex)`, not by payout entitlement ID. This API cannot safely release multiple independently owned slot entitlements for one turn/date. A new slot-entitlement/batch API is required rather than looping the legacy round release RPC.
- The existing SQL lock loop increments trust metrics once per member row. After multiple slots are permitted, that would count one account repeatedly for one cycle unless the account-level update is deduplicated by distinct owner. The initial lock path must also verify all distinct owners transactionally before changing cycle/room status or generating the proof.
- The slot proof verifier should reject empty owner IDs as well as empty/duplicate slot IDs, and should explicitly assert that the resulting order contains exactly every slot ID once (same cardinality and set). Add tamper tests for missing/extra order IDs and empty owner IDs. Proof generation must remain server-side at the final lock; never expose the sealed precommitment secret before lock.

### Required slot-aware API shape before financial migration

Before writing the migration, freeze the following identity contract across SQL, TypeScript and UI:

- **Slot identity:** immutable `ajo_room_members.id` is the canonical slot ID for both legacy and new cycles. Reservation rows must reference exactly one slot/member row; do not infer the link from `user_id`.
- **Join request:** caller identity is authenticated server-side; the request supplies the room, recurring-debit consent, client entropy and idempotency key. The server creates one new slot for every successful unique join intent, even when that account already owns other slots. A retry with the same idempotency key returns the same reservation and slot.
- **Obligation identity:** each obligation references `slot_id` and keeps `user_id` as the wallet/account owner snapshot. Consent is read from that exact slot. Collection idempotency is keyed to the obligation/slot.
- **Rotation identity:** each original rotation entry references `slot_id`, immutable original turn and proof version. The slot owner is committed into the proof. Approved swaps/deferrals are separate overlay events and current-assignment projections; the original rotation rows/proof are not rewritten.
- **Payout identity:** each payout entitlement references one `slot_id`, original turn, effective due date, current beneficiary account, gross amount, fee amount/rate, net amount, status and release transaction. Multiple entitlements may share a turn/date and beneficiary. Account wallet credits may be aggregated in one balanced batch only if every entitlement remains separately itemized and independently idempotent.
- **Flexibility identity:** swap, multi-way swap, deferral, rescue and payout-sharing records must identify the exact affected slot(s). Consent records retain both the authenticated owner account and the slot they control. If one account controls multiple affected slots, the UI must request and persist consent for each slot.
- **Legacy compatibility:** backfill each existing membership's own `id` as its slot ID, link its historical reservation/obligations/rotation/schedule to that slot without changing amounts, recipients, dates, fee rates, proof hashes or released ledger references. Keep legacy RPC signatures available only where needed for historical reads; new writes must use versioned slot-aware RPCs.

No schema or production setting was changed in this audit pass.


### Collection, default, and recovery identity audit — 2027-01-02

A further pass through `trc_ajo_collect_obligation` and rescue/flex RPC bodies confirms additional slot-cross-contamination risks:

- Collection loads the member consent/default context using `(cycle_id,user_id)`. Once an account owns multiple slots, that lookup is ambiguous and can select a different slot's consent or payout-received state. The obligation must carry its exact `slot_id`; recurring-debit consent and slot payout status must be read from that row only.
- Default escalation currently derives severity from the selected member's `payout_received`, inserts restrictions by account/round, and updates payout schedules by cycle/round. The financial event must remain tied to the failed slot obligation. Account-level restriction policy may still apply to the owner, but a default on one slot must not accidentally mutate another slot's payout entitlement or contribution state.
- Rescue transfer currently updates outgoing memberships by `(cycle_id,user_id)`, inserts a replacement membership, and rewrites obligations and payout schedules by account ID. With multiple slots this can transfer several positions unintentionally. Rescue must identify one outgoing `slot_id`, transfer that slot's future obligations/entitlements and consent state atomically, and leave every other slot of both accounts untouched.
- Multi-way swap execution currently represents legs as `userId/fromRound/toRound`, then rewrites rotations/schedules by account and round. It must use slot IDs as the moved objects and retain user IDs only as authenticated consent principals.
- Both the cycle-lock path and payout-release path currently calculate the service fee as a hardcoded 3%. The database cycle schema already stores `service_fee_rate`; new cycles must snapshot and use that value consistently when constructing entitlements and releasing payouts. For legacy cycles, backfill the historical agreed 3% (or the exact stored historic rate if present) without changing already-released amounts or ledger entries. Add fee-rate tests at non-3% rates and rounding boundaries.
- The current lock loop increments `ajo_trust_metrics` once per membership row. Account-level trust metrics must be updated once per distinct owner per completed/activated cycle, while slot-level contribution and payout statistics remain separately reconcilable. Rescue or multiple slots must not inflate the account's completed-cycle count.

The dependency inventory is therefore not complete until all SQL functions, service methods, store methods, UI actions, worker jobs and tests that use membership/user/round identity have been classified as either **slot-scoped** (financial position) or **account-scoped** (identity, KYC, wallet and account-level restrictions).


### SQL RPC dependency inventory — 2027-01-02

The current Ajo migration defines 20 functions. The slot migration/rewrite must explicitly classify and test them as follows:

| Function | Identity scope / required action |
|---|---|
| `trc_ajo_settings_audit_fn` | Settings audit; account-independent. Preserve. |
| `verify_ajo_double_entry_balance` | Ledger integrity; account/slot-independent. Preserve and run against multi-entitlement batches. |
| `ajo_immutable_row_guard` | Append-only/history guard. Preserve; add immutable original allocation and overlay audit protection. |
| `trc_ajo_post` | Ledger posting primitive. Preserve Ordinary-wallet restrictions and idempotency; accept a balanced batch of several slot entitlements. |
| `private.ajo_is_cycle_member` | Account-level membership authorization; remain distinct-owner/account based, not slot count based. |
| `private.ajo_interval_offset` | Schedule calculation. Verify daily, weekly, 14-day, every-four-day/custom, and true calendar-month semantics in Africa/Lagos; do not model monthly as 30 days. |
| `private.ajo_unbiased_shuffle` | Deterministic shuffle primitive. Preserve unbiased rejection sampling; add slot-ID input and versioned proof compatibility. |
| `trc_ajo_create_room_with_cycle` | Room/cycle creation. Capture immutable fee rate, schedule/frequency settings and slot-proof version for new cycles. |
| `private.ajo_lock_cycle_internal` | Slot-scoped lock: verify distinct owners, shuffle slot IDs, persist proof, rotations, obligations and payout entitlements atomically. |
| `trc_ajo_join_reserve_seat` | Slot-scoped reservation: one unique funded slot per idempotency key; multiple slots per owner allowed; capacity row-locked. |
| `trc_ajo_cancel_reservation` | Slot-scoped cancellation/refund; exact reservation/slot only. |
| `trc_ajo_collect_obligation` | Slot-scoped obligation/consent/default state; account-level wallet debit. |
| `trc_ajo_release_payout` | Replace for new cycles with entitlement/batch release; retain a legacy-safe path for historical schedules. |
| `trc_ajo_execute_rescue_transfer` | Transfer exactly one slot and its future entitlements; owner/KYC/restrictions remain account-scoped. |
| `trc_ajo_execute_swap` | Exact slot-to-slot swap with per-slot owner consent and immutable overlay event. |
| `trc_ajo_execute_multiway_swap` | Slot-ID legs, all affected slot owners' explicit consent, conflict validation and append-only overlay. |
| `trc_ajo_accept_flex` | Source-slot entitlement and allocation identity; beneficiary remains an account ID. |
| `trc_ajo_accept_deferral` | Exact requester and volunteer slot IDs; explicit consent even if both slots share one owner. |
| `trc_ajo_launch_renewal` | Account-level returning-member choices must expand into explicit slot choices only when new seats are reserved; never silently clone prior slots. |
| `trc_ajo_public_trust_summaries` | Account-level public trust summary; deduplicate slot activity into account-level cycle metrics. |

This inventory is limited to the functions defined in the original Ajo migration. Before implementing the forward migration, search later migrations for `CREATE OR REPLACE` overrides, triggers, RPC wrappers, generated types, and application callers; the final migration must supersede the latest deployed function definitions, not just the original definitions listed above.


### CI coverage and run-state audit — 2027-01-02

- The active `.github/workflows/trc-pr-validation.yml` runs on pull-request open/synchronize/reopen/ready-for-review, but ignores documentation-only changes. The latest documentation-only commits therefore correctly did not start the full validation workflow; the only check on the current head was Supabase Preview, which completed as `skipped` because the PR is not associated with a Supabase Branch.
- The previous full TRC PR Validation run (`53319166558`, head `1db7e132...`) was cancelled before dependency installation and before any unit, typecheck, build or database replay step ran. It is not a passing or failing test result; it provides no acceptance evidence.
- The workflow's TypeScript unit-test command currently does not include the Ajo domain/rules, service-integration, API-route or schema/security test files. The fresh-database replay does run `scripts/db/ajo-migration.test.mjs`, but it validates the current migration rather than the new slot-aware migration until that is added.
- Before marking PR #417 ready, update CI so the Ajo domain/rules, service integration, API routes, schema/security, worker idempotency, slot migration replay, multi-slot concurrency and payout-ledger batch tests are mandatory checks. A docs-only run must never be represented as having validated financial code.

Current PR #417 remains open and draft. No successful full validation run is available for the current feature branch.


### Live catalog verification and proof-boundary hardening — 2027-01-02

A read-only query against the connected TRC Supabase project confirms that the live database currently has these exact identity constraints/indexes:

- `ajo_room_members`: unique `(cycle_id,user_id)` and partial unique `(cycle_id,assigned_turn)` where turn is not null.
- `ajo_seat_reservations`: partial unique `(cycle_id,user_id)` while status is PENDING_HOLD, FUNDED_HOLD or CONFIRMED_IN_CYCLE; idempotency key is independently unique.
- `ajo_contribution_obligations`: unique `(cycle_id,round_number,user_id)`; idempotency key independently unique.
- `ajo_payout_rotations`: unique `(cycle_id,user_id)` and primary key `(cycle_id,turn_number)`.
- `ajo_payout_schedules`: unique `(cycle_id,round_number)`.

The live catalog query also confirmed the original Ajo functions are still installed under their original signatures; no later Ajo-specific replacement function was discovered in the connected migration history. The live `private.ajo_interval_offset` already handles daily, weekly, biweekly, monthly calendar intervals and custom day intervals; custom interval is currently a day multiplier, so a distinct four-day frequency can be represented as custom=4 without changing monthly semantics. The schedule engine and UI must still expose this clearly.

The live Ajo ledger immutability triggers remain attached to ledger entries and ops audit logs. The forward migration must not weaken those triggers or rewrite historical ledger entries. It must add separately append-only slot allocation, overlay-consent and payout-entitlement audit records, while keeping current ledger balancing guarantees.

The slot proof boundary has now been hardened in TypeScript:
- proof verifier rejects unsupported algorithm versions, malformed timestamps/hashes, empty or untrimmed slot/owner identifiers, missing/extra/duplicate/unknown order entries, and malformed runtime payloads without throwing;
- proof generation rejects untrimmed identifiers rather than accepting ambiguous canonical identities;
- added tests cover missing, extra, duplicate, blank order entries, empty/whitespace owners, untrimmed slot IDs, invalid algorithm and malformed timestamps.

These changes only harden the isolated proof helper. They do not activate multiple slots in the join path and do not change the database.


### Live RLS, grants, and migration-harness compatibility — 2027-01-02

Read-only live catalog checks confirmed:

- Ajo financial tables are protected by RLS; the current policies deny direct authenticated-client writes to room, member, cycle, rotation, payout schedule, ledger, swaps, flex, deferral, rescue and trust tables. Member-owned read policies are scoped by `auth.uid()` for reservations, obligations, restrictions, verification references, notifications and appeals; room chat uses the private cycle-membership helper.
- Current public Ajo `SECURITY DEFINER` RPCs have EXECUTE grants to `service_role` and `postgres`, not PUBLIC or authenticated. Preserve this least-privilege boundary for every new RPC and explicitly revoke default PUBLIC execute before granting the intended role.
- New slot, payout-entitlement, payout-batch and overlay-consent tables must have RLS enabled, deny direct client writes, and expose only narrow member-owned read policies or server RPCs. New read views must be `security_invoker=true` where supported or placed in a private schema with explicit grants.
- The existing SQL harness `scripts/db/ajo-migration.test.mjs` assumes the legacy behavior: one slot per account, a legacy `ordered_user_ids` proof, and a 3% fee. Preserve its legacy compatibility assertions, then add a separate new-cycle slot-aware journey asserting multiple slots per owner, distinct-owner KYC lock gating, multiple entitlements on one effective turn/date, exact slot collection consent, multiple same-owner payouts, fee snapshot rates other than 3%, and independent entitlement/batch replay. Do not silently change historical-cycle expectations to the new model.
- The live schema has no slot identity columns on reservations, obligations, payout rotations/schedules, swap offers, multiway legs, deferrals, flex offers or rescue listings. The migration must add explicit slot references to each affected financial position/overlay and backfill existing rows through the unique legacy `(cycle_id,user_id)` membership mapping before removing any account-based uniqueness.

The connected database was queried read-only. No schema, RLS policy, function grant, Ajo setting, cron job or financial ledger row was changed.


### Cycle-lock verification gate — confirmed missing in live SQL

A live read of `private.ajo_lock_cycle_internal` confirms that the current function:
- selects reserved member `user_id` values and compares row count to `target_member_count`;
- does not query `profiles.is_verified`, `connections_verification_records`, or `ajo_verification_references`;
- proceeds to activate memberships, reveal the allocation seed, create rotation/schedule/obligation rows and increment trust metrics without a database-level KYC/admin-verification gate.

The application adapter `TrcIdentityVerificationAdapter.getVerificationStatus` establishes the authoritative precedence that the new lock RPC must match for each **distinct owner account**:

1. If any shared `connections_verification_records` exist, the newest decision is authoritative. It is verified only when status is `verified` and expiry is null or later than the lock timestamp. A later pending/manual-review/rejected/failed/expired decision overrides older success and the legacy profile badge.
2. Only when no shared Connections verification record exists may `profiles.is_verified=true` serve as the legacy TRC Admin fallback.
3. Only when neither shared record nor profile fallback applies may `ajo_verification_references` be accepted, and only when status is `VERIFIED` and expiry is null or later than the lock timestamp.

The slot-aware lock transaction must collect distinct slot owners, lock/validate their account verification state against the same timestamp, and abort before revealing the precommitment or changing cycle/room/member state if any owner is unverified, pending, rejected or expired. KYC is account-level, so an account owning several slots is verified once, while each slot remains an independent financial position. Never copy raw BVN/NIN, biometric data or provider payloads into Ajo tables; use only the existing shared identity decision and opaque references.


### Forward-migration data model — implementation blueprint

The safe migration path is additive first, then versioned writes; do not repurpose the old round schedule as a multi-entitlement table.

1. **Canonical slot:** `ajo_room_members.id` remains the immutable slot ID. Add a composite unique key on `(cycle_id,id)` only if needed for scoped foreign keys. Remove the unique `(cycle_id,user_id)` constraint only after all historical rows are verified one-to-one and all dependent records are backfilled.
2. **Reservation:** add `slot_id` to `ajo_seat_reservations`, link it to the exact membership row, and replace the active uniqueness rule with `(cycle_id,slot_id)`. Keep globally unique idempotency keys. New join RPC creates exactly one RESERVED member slot and one reservation in the same transaction; retries return that same slot. A new idempotency key deliberately requests another slot.
3. **Contribution obligation:** add non-null `slot_id` for new rows and a foreign key to the member slot. Backfill legacy rows by their currently unique `(cycle_id,user_id)` membership. Replace uniqueness with `(cycle_id,round_number,slot_id)`; retain `user_id` as the immutable account/wallet-owner snapshot. Collection checks consent on that exact slot and debits the account wallet once per slot obligation.
4. **Original rotation:** add `slot_id` to rotation rows; preserve `user_id` as the owner snapshot. For new cycles, use the slot proof version and keep original slot-to-turn rows immutable. Historical rows retain their v2 user proof and must continue to verify. Do not rewrite a historical commitment hash or reveal secret.
5. **Payout entitlements:** add a new `ajo_payout_entitlements` table, one independently idempotent entitlement per slot per cycle. Store original slot/turn, current effective turn, due timestamp, beneficiary account, gross amount, captured fee rate, fee, net amount, status, and release transaction reference. Do not add a uniqueness constraint on effective turn or due date: multiple slots may intentionally share the same effective turn/date and the same account may receive multiple entitlements.
6. **Payout batches:** add a release-batch table keyed by an idempotency key and a due-date/timezone window. Each batch has child entitlement links. A batch may credit one owner once or several owners, but every entitlement remains separately itemized, independently status-tracked and reconcilable. A retry must return the same batch and must never credit an entitlement twice. Update `ajo_room_members.payout_received` only for the exact slot whose entitlement was released.
7. **Round schedules:** retain `ajo_payout_schedules` for legacy cycles and, if useful, as the contribution-round/pool summary for new cycles. It must not remain the unique source of payout-recipient identity for new cycles. A new read model should show all entitlements grouped by effective turn/date and owner, with pool totals, fee, net amounts and release status.
8. **Consent overlays:** add append-only overlay events and per-slot consent rows for swaps, multi-way swaps, deferrals, payout sharing and rescue transfers. Each event references the exact source/target slot IDs and authenticated account owners. Keep the initial rotation proof immutable; derive effective assignments from accepted overlays. Same-owner slot exchanges still require explicit consent for each affected slot. Do not collapse consent into a set of unique user IDs.
9. **Rescue:** add outgoing `slot_id` and incoming owner account to the rescue listing. Incoming owners may already own other slots in the same cycle, subject to slot capacity and all existing eligibility checks. Transfer only that slot's future obligations/entitlements and record the transfer as an audited overlay.
10. **Account verification:** lock the cycle only after every distinct slot owner passes the shared TRC identity authority check. Account KYC is not multiplied by slot count.
11. **Trust metrics:** aggregate completed-cycle metrics once per distinct account per cycle; preserve per-slot contribution/payout statistics separately.
12. **Legacy boundary:** existing cycles with original allocation algorithm remain on their legacy execution path unless a carefully tested, reversible mapping is proven. Backfill slot IDs from the historical membership primary key, never from a new generated ID. Preserve every old payout amount, fee, due date, allocation JSON, release ledger ID and transaction reference.

### Atomic release and Africa/Lagos deadline

- Store due dates as absolute `timestamptz` instants calculated from the Africa/Lagos calendar, not by assuming a 24-hour or 30-day month.
- The payout window is the local calendar interval [00:00, 03:00) Africa/Lagos on the entitlement due date. The scheduled worker should claim due batches under a single database lease/advisory lock, with row-level `FOR UPDATE SKIP LOCKED` on eligible batches.
- Before crediting, validate all obligations/pool funding, entitlement amounts, captured fee rate, account beneficiary, accepted overlays and ledger idempotency references inside one transaction.
- On a ledger error, leave entitlements unreleased, persist retry diagnostics, and alert operations. If the three-hour window expires, mark the deadline breach and alert; recovery may continue only through an explicit audited retry policy. Never silently report an on-time payout when the deadline was missed.
- The worker should sweep contribution collections and due payout batches, but each subsystem needs separate counts/errors and independent idempotency. Prevent overlap across GitHub Actions and any future pg_cron invocation using one database-owned lease. Alert if the worker has not completed a successful run near the end of the payout window.

This is a design contract, not an applied migration. No live DDL or financial writes were made.


### Local-calendar scheduling defect confirmed in live cycle lock

The live lock function calculates both payout and contribution due instants as `p_now + private.ajo_interval_offset(...)`. This preserves the exact lock time-of-day and session-timezone interval arithmetic; it does **not** normalize due dates to Africa/Lagos midnight. Therefore a cycle locked at 14:37 local time currently gets later due instants at 14:37, which is incompatible with the required payout release window beginning at 00:00.

The new schedule function must anchor on the cycle's Lagos calendar date and calculate each due date as a local calendar date before converting it to `timestamptz`:
- base date: `(p_now AT TIME ZONE 'Africa/Lagos')::date`;
- daily/weekly/biweekly/custom: add the intended number of calendar days to that date;
- monthly: add calendar months to the original base date (so Jan 31 + 2 months is calculated from the original anchor, with PostgreSQL month-end clamping), not a repeated 30-day interval;
- due instant: local date at 00:00 in `Africa/Lagos`, converted back to `timestamptz`.

Use the same calculation for payout entitlements and contribution obligations so the pool round and contribution round remain aligned. The first-round seat hold remains credited as already paid, but its due date still needs the same local calendar anchor. Add boundary tests for a lock at a non-midnight local time, UTC/Lagos date crossover, month-end (Jan 29/30/31), leap February, biweekly 14 days and custom every-four-days. Payout processing must use the [00:00, 03:00) Lagos window and alert on a missed window; it must not rely on the worker's host timezone.


### Service/API idempotency and multi-slot UX defects

The live `AjoService.expressInterest` path has two independent one-slot blockers:

- It computes `alreadyMemberInCycle` by searching active memberships for the same `userId`, then `evaluateEntryQualification` returns `ALREADY_MEMBER`. Both must become slot-count/capacity based for the new slot-aware API; account verification, red/yellow restrictions and wallet checks remain account-scoped.
- When the caller omits an idempotency key, the service derives `join-{roomId}-c{cycleNumber}-{userId}`. Every later slot request from the same account therefore replays the first join rather than reserving a new slot. The client must submit a fresh per-slot idempotency key, and the server must return the existing slot for retries of that exact key. Do not auto-create multiple slots from a generic retry.

Other related API/UI changes required:
- The join result must return both `reservationId` and `slotId`; the UI should display the additional slot being reserved and show all slots owned by the account separately.
- Cancellation currently accepts only `roomId + userId`. Once one account has multiple pending holds, that is ambiguous. New cancellation must require the exact `reservationId` or `slotId`, authenticate the owner server-side, and refund only that hold.
- Join notification idempotency currently keys on room/cycle/user, so it suppresses subsequent slot-reservation notices. Key the reservation notice by reservation/slot ID. At cycle lock, notify each distinct owner once with all of their assigned slots/turns, rather than skipping or duplicating based on membership row iteration.
- Member views, payout schedule views, statements and chat summaries must show per-slot amounts/turns while aggregating totals at the account level. One account's own slots must not be mistaken for other members or hidden from that account.
- UI must present each additional seat as a separate financial commitment, show the contribution/escrow amount and consent, and require a deliberate action for every extra slot. A retry must not accidentally create another seat, and a fresh request must not silently be treated as a retry.
