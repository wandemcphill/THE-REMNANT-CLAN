-- Lock a scheduled sponsored giveaway cutoff once it has arrived.
-- This closes the gap between the published cutoff and the next cron minute.
CREATE OR REPLACE FUNCTION public.trc_sponsored_giveaway_set_draw_at(
  p_giveaway_id uuid,
  p_draw_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_giveaway public.trc_sponsored_giveaways%rowtype;
BEGIN
  IF v_uid IS NULL OR NOT (SELECT private.is_admin()) THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  IF p_draw_at IS NULL THEN
    RAISE EXCEPTION 'A scheduled draw time is required';
  END IF;

  IF p_draw_at <= now() THEN
    RAISE EXCEPTION 'Draw time must be in the future';
  END IF;

  SELECT *
    INTO v_giveaway
    FROM public.trc_sponsored_giveaways
   WHERE id = p_giveaway_id
   FOR UPDATE;

  IF NOT FOUND OR v_giveaway.status <> 'open' THEN
    RAISE EXCEPTION 'Giveaway is not open for scheduling';
  END IF;

  IF v_giveaway.draw_at IS NOT NULL AND now() >= v_giveaway.draw_at THEN
    RAISE EXCEPTION 'Scheduled draw cutoff has passed; the draw schedule is locked';
  END IF;

  UPDATE public.trc_sponsored_giveaways
     SET draw_at = p_draw_at,
         updated_at = now()
   WHERE id = p_giveaway_id;

  RETURN jsonb_build_object(
    'giveaway_id', p_giveaway_id,
    'draw_at', p_draw_at,
    'schedule_locked_at_cutoff', true
  );
END;
$function$;
