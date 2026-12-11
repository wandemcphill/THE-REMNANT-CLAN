-- N1: On raffle settle, always write in-app trc_notifications for ticket holders
-- (winners + non-winners) independent of competition_raffle channel prefs / worker.
-- Opt-in channels (push / sms / whatsapp / email) remain preference-gated.
-- Skip enqueueing channel = in_app here to avoid duplicate inbox rows via the worker.

create or replace function private.trc_comm_enqueue_raffle_results(p_draw_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec record;
  v_win public.trc_raffle_results%rowtype;
  v_template text;
  v_event text;
  v_vars jsonb;
  v_url text;
  v_key text;
  v_channel text;
  v_title text;
  v_body text;
begin
  for rec in
    select distinct t.user_id
    from public.trc_raffle_tickets t
    where t.draw_id = p_draw_id
  loop
    select * into v_win
    from public.trc_raffle_results r
    where r.draw_id = p_draw_id and r.winner_user_id = rec.user_id;
    if found then
      v_event := 'raffle_winner';
      v_template := 'trc_raffle_winner';
      v_url := '/wallet';
      v_title := 'Raffle result';
      v_body := 'Your prize is in your withdrawable balance.';
      v_vars := jsonb_build_object(
        'title', v_title,
        'rank', v_win.rank::text,
        'payout', v_win.payout_amount::text,
        'outcome', 'You won',
        'url', v_url,
        'body', v_body
      );
    else
      v_event := 'raffle_personal';
      v_template := 'trc_raffle_result';
      v_url := '/raffle';
      v_title := 'Raffle result';
      v_body := 'Your ticket was not selected in this draw.';
      v_vars := jsonb_build_object(
        'title', v_title,
        'outcome', 'You were not selected',
        'url', v_url,
        'body', v_body
      );
    end if;

    -- Always land an in-app inbox row (idempotent; no channel consent required).
    perform public.trc_notify(
      rec.user_id,
      null,
      'raffle_result',
      v_title,
      v_body,
      'raffle_draw',
      p_draw_id,
      jsonb_build_object(
        'url', v_url,
        'event_type', v_event,
        'template_key', v_template,
        'outcome', v_vars->>'outcome',
        'rank', v_vars->>'rank',
        'payout', v_vars->>'payout'
      ),
      'raffle-inapp:' || v_event || ':' || p_draw_id::text || ':' || rec.user_id::text
    );

    for v_channel in
      select pref.channel
      from public.trc_comm_preferences pref
      where pref.user_id = rec.user_id
        and pref.category = 'competition_raffle'
        and pref.opted_in = true
        and pref.channel is distinct from 'in_app'
    loop
      v_key := v_event || ':' || p_draw_id::text || ':' || v_channel || ':' || rec.user_id::text;
      perform public.trc_comm_enqueue(
        rec.user_id, v_event, 'competition_raffle', v_channel, v_template,
        v_vars, v_url, v_key, p_draw_id, null
      );
    end loop;
  end loop;
end;
$$;
