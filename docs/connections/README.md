# TRC Connections + Blueprint

Love, Friends, Requests, Nikah (with Wali), Introductions (double consent) and TRC Blueprint with event-driven Blueprint Watch,
integrated into the existing TRC platform (Next.js 16, Supabase, Render). Ships OFF behind `TRC_CONNECTIONS_ENABLED`.

- [REPORT.md](./REPORT.md): what is done, what is tested, what is not, and verification results (**start here**)
- [API.md](./API.md): endpoints, envelope, errors, limits
- [SCHEMA.md](./SCHEMA.md): tables, RLS model, SQL invariants
- [ENV_AND_DEPLOYMENT.md](./ENV_AND_DEPLOYMENT.md): environment variables, migrations, worker, Didit, rollout and rollback

Code: `src/lib/connections/` (services, engines, router, stores), `src/app/connections/` and `src/components/connections/` (UI),
`src/app/api/connections/` and `src/app/api/webhooks/didit/` (routes), `supabase/migrations/2026137*.sql`.
Run the tests with `npx vitest run src/lib/connections`.
