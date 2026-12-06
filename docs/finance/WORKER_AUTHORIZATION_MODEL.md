# Worker authorisation model (Phase 8.2)

## Trusted callers

| Path | Proof | Notes |
|---|---|---|
| `service_role` JWT | `coalesce(auth.role(),'') = 'service_role'` | Owner Next.js routes check `isPlatformOwnerRole` then use the service client |
| Platform owner JWT | `private.is_platform_owner()` | Helper only; worker RPCs revoke `EXECUTE` from `authenticated` |
| `pg_cron` | `session_user in ('postgres','supabase_admin')` | Survives nested `SECURITY DEFINER` (unlike `current_user`) |

## Forbidden

- Using `current_user` inside a `SECURITY DEFINER` body as proof of the HTTP caller
- Trusting a client-controlled GUC as worker identity
- Granting ordinary `authenticated` clients `EXECUTE` on publish/freeze/settle/cancel/generate/process/expire workers

## Helper

`private.trc_finance_worker_authorized()` is `SECURITY INVOKER` with `search_path = ''`.

Call sites must use:

```sql
if private.trc_finance_worker_authorized() is not true then
  raise exception '...';
end if;
```

## Owner HTTP pattern

1. Cookie session → `auth.getUser()`
2. Profile role must be `mumcy_imisi`
3. Invoke worker RPC with `createServiceRoleClient()`

See `src/app/api/finance/raffle/generate/route.ts`, `src/app/api/finance/p2p/expire/route.ts`, `src/lib/finance/raffle-draw.ts`.
