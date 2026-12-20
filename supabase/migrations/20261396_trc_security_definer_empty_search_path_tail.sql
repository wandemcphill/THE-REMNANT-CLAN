-- Final replay pass: all historical feature migrations have created their RPCs.
-- Re-apply empty search_path to every client-executable SECURITY DEFINER public RPC
-- that still carries the old public path, converging clean replay with production.
do $$
declare
  f record;
begin
  perform set_config('search_path', 'pg_catalog', true);

  for f in
    select p.oid::regprocedure as signature
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.prosecdef
      and p.proconfig @> array['search_path=public']::text[]
      and (
        has_function_privilege('anon',p.oid,'EXECUTE')
        or has_function_privilege('authenticated',p.oid,'EXECUTE')
      )
  loop
    execute format('alter function %s set search_path = %L', f.signature, '');
  end loop;
end;
$$;
