# Phase 8.2 defect matrix

**Project:** `jjpuqygbteoqeutgvuab`  
**payment_mode:** `paused` (restored)

| ID | Defect | Root cause | Fix | Status |
|---|---|---|---|---|
| A1 | Worker helper trusts `current_user` | Inside SECURITY DEFINER, `current_user` is function owner | `session_user` + service_role/owner; revoke authenticated EXECUTE | LIVE-VERIFIED |
| A2 | Align migration omitted from apply script | Four-file default list | Forward `20261208_trc_phase82_worker_auth.sql`; retire patch script | REPO + LIVE-APPLIED |
| B1 | Approved queued transfers attributed to owner | Decide called transfer under owner JWT | `p_on_behalf_of` + ledger actor = requester | LIVE-APPLIED |
| B2 | Direct transfer bypass | EXECUTE granted to authenticated | Revoke; request/decide only | LIVE-APPLIED |
| B3 | Daily exposure misses approved queue | Pending dropped; actor wrong | Daily helper = posted(requester)+pending | LIVE-APPLIED |
| B4 | No permission row lock | Concurrent reads | `FOR UPDATE` on permission | LIVE-APPLIED |
| C1 | Admin-closed reopenable | Closed branch was `null` | `admin_closed` sticky + raise | LIVE-APPLIED |
| C2 | Cross-currency spread compare | Opposite rate ignored fiat | Same fiat + lock | LIVE-APPLIED |
| D1 | Double-count inventory | Wallet−escrow−orders vs available | Wallet vs sum active sell qty | LIVE-APPLIED |
| D2 | Weak P2P idempotency | Rate/method ignored | Validate all material args | LIVE-APPLIED |
| D3 | Admin refund no capacity restore | Missing flag path | `trc_p2p_restore_capacity_once` | LIVE-APPLIED |
| E1 | Signed URL without audit | Insert ignored | Audit first, fail closed | REPO |
| E2 | Moderator storage SELECT | Broad policy | Dropped reviewer storage select | LIVE-APPLIED |
| E3 | KYC on public CDN | `/api/upload` Cloudinary/R2 | `/api/finance/kyc/upload` private bucket | REPO |
| F1 | Provider ref stamp ignored | Update error discarded | `trc_coin_stamp_wholesale_provider_reference` | LIVE-APPLIED |
| F2 | Ambiguous init releases inventory | Catch-all release | Release only definitive 4xx | REPO |
| G1 | Ranked splits ≠ 100 | Equal `round(100/n)` | Remainder on last rank | LIVE-APPLIED + UNIT |
| G2 | Draw UUID case drift | TS did not lower | `.toLowerCase()` | UNIT |
| G3 | `select *` on draws | Could request seed_cipher | Explicit columns; drop column | LIVE-APPLIED |
| H1 | No job run table | Only cron details | `trc_finance_job_runs` | LIVE-APPLIED |
