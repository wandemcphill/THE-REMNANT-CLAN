-- Align freeze/settle/cancel/expire authorization with cron/postgres workers.
-- Idempotent: replaces known auth predicates with private.trc_finance_worker_authorized().

do $$
declare
  r record;
  def text;
  updated text;
begin
  if to_regprocedure('private.trc_finance_worker_authorized()') is null then
    raise exception 'private.trc_finance_worker_authorized() missing';
  end if;

  for r in
    select p.oid, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'trc_raffle_freeze_draw',
        'trc_raffle_settle_draw',
        'trc_raffle_cancel_refund_draw',
        'trc_p2p_expire_order'
      )
  loop
    def := pg_get_functiondef(r.oid);
    updated := replace(
      def,
      $old$if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'owner or service role required';
  end if;$old$,
      $new$if not private.trc_finance_worker_authorized() then
    raise exception 'owner or service role required';
  end if;$new$
    );
    updated := replace(
      updated,
      $old$if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'expire requires owner or service role';
  end if;$old$,
      $new$if not private.trc_finance_worker_authorized() then
    raise exception 'expire requires owner or service role';
  end if;$new$
    );
    if updated is distinct from def then
      execute updated;
    end if;
  end loop;
end $$;
