-- Make the gifts API view respect caller privileges and the base table's RLS policy.
alter view public.trc_gifts_public
  set (security_invoker = true);