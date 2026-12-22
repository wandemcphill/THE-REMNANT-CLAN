-- Make every withdrawable-prize winner's next action the protected P2P sell book.
-- The order flow itself is unchanged: TRC Coin is debited into ledger escrow before
-- the order is returned, and the two participant order desks expose only their
-- own counterparty's WhatsApp snapshot while escrow is active.

create or replace function private.trc_arena_notify_prize_payouts(
  p_match_id uuid,
  p_event_id text,
  p_payouts jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_i int;
  v_n int;
  v_user_id uuid;
  v_amount numeric(24, 4);
  v_url text := '/marketplace/sell?asset=trc_coin';
  v_title text := 'Arena prize';
  v_body text;
begin
  if p_match_id is null or p_event_id is null then
    return;
  end if;
  if jsonb_typeof(p_payouts) <> 'array' then
    return;
  end if;

  v_n := jsonb_array_length(p_payouts);
  for v_i in 0..v_n - 1 loop
    v_user_id := nullif(p_payouts->v_i->>'user_id', '')::uuid;
    v_amount := nullif(p_payouts->v_i->>'amount_trc', '')::numeric(24, 4);
    if v_user_id is null or v_amount is null or v_amount <= 0 then
      continue;
    end if;

    v_body := 'Your Arena prize of ' ||
      trim(to_char(v_amount, 'FM999999999999990.9999')) ||
      ' TRC is in your Withdrawable Prize balance. You can sell it to a verified trader through the P2P marketplace.';

    perform public.trc_notify(
      v_user_id,
      null,
      'arena_result',
      v_title,
      v_body,
      'arena_match',
      p_match_id,
      jsonb_build_object(
        'url', v_url,
        'event_type', 'arena_winner',
        'template_key', 'trc_arena_winner',
        'outcome', 'You won',
        'payout', v_amount::text,
        'event_id', p_event_id
      ),
      'arena-inapp:arena_winner:' || p_event_id || ':' || v_user_id::text
    );
  end loop;
end;
$function$;

create or replace function private.trc_comm_enqueue_raffle_results(p_draw_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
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
    select *
      into v_win
      from public.trc_raffle_results r
     where r.draw_id = p_draw_id
       and r.winner_user_id = rec.user_id;

    if found then
      v_event := 'raffle_winner';
      v_template := 'trc_raffle_winner';
      v_url := '/marketplace/sell?asset=trc_coin';
      v_title := 'Raffle result';
      v_body := 'Your prize is in your Withdrawable Prize balance. Sell it to a verified trader through the P2P marketplace.';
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
        rec.user_id,
        v_event,
        'competition_raffle',
        v_channel,
        v_template,
        v_vars,
        v_url,
        v_key,
        p_draw_id,
        null
      );
    end loop;
  end loop;
end;
$function$;
