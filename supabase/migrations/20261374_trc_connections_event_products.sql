-- Event listings are paid in TRC Coin through the existing Connections products.
-- The first live standard event stays free. Another listing, and featured placement, are these products.
-- Fiat figures are display only. Paid placement never bypasses blocks, age, or privacy.
do $$
declare cname text;
begin
  select con.conname into cname
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public' and rel.relname = 'connections_products' and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%spotlight%';
  if cname is not null then
    execute format('alter table public.connections_products drop constraint %I', cname);
  end if;
end $$;

alter table public.connections_products
  add constraint connections_products_category_check
  check (category in ('premium', 'boost', 'spotlight', 'request', 'search', 'travel', 'blueprint', 'event'));

insert into public.connections_products (code, name, category, description, price_trc, duration_days, entitlement_key, limits, max_per_day, refund_policy, display_prices) values
  ('event_standard', 'Event listing', 'event', 'Keep up to three live events for 14 days. Your first live event is free.', 30, 14, 'event_standard', '{"live_events":3}', 5, 'full_before_use', '{"NGN":450,"GBP":0.25,"USD":0.3,"CAD":0.4}'),
  ('event_featured', 'Featured event', 'event', 'Labelled featured placement on Events for 7 days, among people who already qualify to see you.', 100, 7, 'event_featured', '{}', 5, 'full_before_use', '{"NGN":1500,"GBP":0.8,"USD":1,"CAD":1.3}')
on conflict (code) do nothing;
