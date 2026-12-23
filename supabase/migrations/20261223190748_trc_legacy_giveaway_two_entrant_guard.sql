-- Prevent one-person winner selection through the legacy loyalty-ticket giveaway RPC.
do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  v_def := pg_get_functiondef('public.draw_giveaway_winners(uuid)'::regprocedure);
  if position('v_distinct_entries' in v_def) = 0 then
    v_old := $old$  v_drawn integer := 0;
  r record;$old$;
    v_new := $new$  v_drawn integer := 0;
  v_distinct_entries integer;
  r record;$new$;
    if position(v_old in v_def) = 0 then raise exception 'Could not locate legacy giveaway draw declaration'; end if;
    v_def := replace(v_def,v_old,v_new);

    v_old := $old$  perform set_config('trc.trusted_rpc', '1', true);$old$;
    v_new := $new$  select count(distinct user_id)::int into v_distinct_entries
  from public.giveaway_entries
  where giveaway_id = p_giveaway_id;

  if v_distinct_entries < 2 then
    raise exception 'At least two distinct accounts must enter before a giveaway draw can run';
  end if;

  perform set_config('trc.trusted_rpc', '1', true);$new$;
    if position(v_old in v_def) = 0 then raise exception 'Could not locate legacy giveaway winner selection point'; end if;
    v_def := replace(v_def,v_old,v_new);
    execute v_def;
  end if;
end
$migration$;

