/**
 * RETIRED — Phase 8.2.
 *
 * Do not use this script to rewrite live function bodies.
 * Apply the forward migration instead:
 *   supabase/migrations/20261208_trc_phase82_worker_auth.sql
 *
 * The previous string-replace approach installed a broken
 * current_user-based helper into SECURITY DEFINER workers.
 */
console.error(
  "patch-worker-auth.mjs is retired. Apply 20261208_trc_phase82_worker_auth.sql via scripts/finance/apply-phase82-migrations.mjs"
);
process.exit(1);
