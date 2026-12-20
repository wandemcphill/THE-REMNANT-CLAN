-- Guarded early copy: Arena queue functions are defined by prior Arena
-- migrations, but keep this migration safe if a clean replay lacks either
-- optional function at this point. The final 20261396 tail repeats the pins.
do $$
begin
  if to_regprocedure('public.trc_arena_active_queue_match(uuid)') is not null then
    alter function public.trc_arena_active_queue_match(uuid)
      set search_path = '';
  end if;
  if to_regprocedure('public.trc_arena_release_queue_assignments_for_match()') is not null then
    alter function public.trc_arena_release_queue_assignments_for_match()
      set search_path = '';
  end if;
end;
$$;
