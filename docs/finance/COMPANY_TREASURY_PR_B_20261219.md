# PR B — Company treasury and Sponsor experience

**Branch:** `feature/trc-company-treasury-sponsor-ux`  
**Base:** `main` @ PR #13 merge

## Implemented
- `company:{sponsor_id}:trc_coin` ledger accounts (`account_kind = company`)
- `trc_coin_ensure_company_accounts`, created on sponsor upsert
- Owner-only `trc_company_treasury_admin_fund` (platform treasury → company)
- Operator permissions: `can_manage_profile`, `can_spend_treasury`
- Member search RPC for operator assignment
- Raffle company sponsorship debits **company treasury**, never personal wallet fallback
- Admin sponsor UX: catalogue/social/business JSON, edit, treasury views, funding
- Public `/sponsors/[slug]`: catalogue, social, business details, Follow/Gift via InteractionBar

## Explicit non-actions
- No Paystack/Korapay company top-up (providers remain paused)
- No Athlete category
- Do not merge without review; do not apply migration to production without authorisation

## Migration
- `20261219_trc_company_treasury_sponsor_ux.sql`
