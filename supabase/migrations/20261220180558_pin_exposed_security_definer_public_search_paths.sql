-- Tighten SECURITY DEFINER search paths for client-executable public RPCs.
-- This early production-stamped migration may run before some feature RPCs exist
-- in a clean replay; it changes only the functions present at this point.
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
