do $$
declare
  v_con text;
begin
  for v_con in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'trc_notifications'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%kind%'
  loop
    execute format('alter table public.trc_notifications drop constraint %I', v_con);
  end loop;

  alter table public.trc_notifications
    add constraint trc_notifications_kind_check check (kind in (
      'gift_received',
      'comment',
      'like',
      'vote',
      'follow',
      'entry_featured',
      'campaign_reward',
      'competition_status',
      'live_alert',
      'raffle_result',
      'arena_result',
      'sponsor_message',
      'communication',
      'milestone',
      'dm_request',
      'dm_accepted',
      'sticker_pack_gift',
      'challenge_invite',
      'level_up',
      'gifter_tier_up',
      'box_game_winner',
      'p2p_trade'
    ));
end $$;
