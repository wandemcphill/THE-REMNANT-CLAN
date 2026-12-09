-- Let pg_cron run the daily raffle generator.
--
-- trc_raffle_generate_weekly_instances (daily job trc-raffle-generate-weekly, runs as postgres) calls
-- trc_raffle_publish_seed_commit. 20261217 changed that RPC's gate to service_role or the platform owner, which
-- rejects the postgres session. Live's daily job has failed with 'owner or service role required' since 2026-12-07.
--
-- This restores the worker gate used by the other scheduled raffle RPCs (private.trc_finance_worker_authorized,
-- defined in 20261208): service_role JWT, platform owner, or session_user postgres/supabase_admin. Session user is
-- not changed by SECURITY DEFINER, and API callers connect as authenticator, so API access does not widen.
-- Nothing else in the function changes. Grants are unchanged.

CREATE OR REPLACE FUNCTION public.trc_raffle_publish_seed_commit(p_draw_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_draw public.trc_raffle_draws%rowtype;
  v_seed text;
  v_commit text;
  v_algo text := 'rejection_sha256_v2';
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;

  select * into v_draw
  from public.trc_raffle_draws
  where id = p_draw_id
  for update;

  if not found then
    raise exception 'draw not found';
  end if;

  if v_draw.seed_commit is not null then
    perform private.trc_raffle_freeze_fee_internal(p_draw_id);
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'seed_commit', v_draw.seed_commit,
      'algorithm_version', coalesce(v_draw.selection_algorithm_version, v_algo)
    );
  end if;

  if v_draw.status not in ('scheduled', 'open') then
    raise exception 'seed commit only allowed while draw is scheduled/open';
  end if;

  if exists (select 1 from public.trc_raffle_tickets where draw_id = p_draw_id) then
    raise exception 'cannot create seed after tickets exist';
  end if;

  v_seed := encode(extensions.gen_random_bytes(32), 'hex');
  v_commit := encode(extensions.digest(convert_to(v_seed, 'UTF8'), 'sha256'), 'hex');

  insert into private.trc_raffle_draw_secrets (draw_id, seed_hex, algorithm_version)
  values (p_draw_id, v_seed, v_algo);

  update public.trc_raffle_draws
  set seed_commit = v_commit,
      seed_cipher = null,
      selection_algorithm_version = v_algo,
      status = case when status = 'scheduled' then 'open' else status end
  where id = p_draw_id;

  perform private.trc_raffle_freeze_fee_internal(p_draw_id);

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'seed_commit', v_commit,
    'algorithm_version', v_algo
  );
end;
$function$;
