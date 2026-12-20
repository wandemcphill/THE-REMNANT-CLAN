-- Persistent head-to-head sessions for Connections standalone quiz packs and Quiz Show duels.
-- Questions are drawn once server-side and shared by both participants; answers remain private until completion.
create table if not exists public.trc_connections_quiz_duels (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null unique references public.trc_challenges(id) on delete cascade,
  challenge_token text not null unique,
  game_type text not null check (game_type = 'quiz_show' or game_type like 'quiz_pack:%'),
  pack_id text not null,
  question_ids text[] not null,
  question_count smallint not null check (question_count between 5 and 20),
  question_seconds smallint not null default 25 check (question_seconds between 10 and 60),
  status text not null default 'waiting' check (status in ('waiting', 'active', 'completed', 'expired')),
  challenger_ready_at timestamptz,
  recipient_ready_at timestamptz,
  started_at timestamptz,
  expires_at timestamptz not null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint trc_connections_quiz_duels_question_count_chk check (cardinality(question_ids) = question_count),
  constraint trc_connections_quiz_duels_pack_chk check (
    pack_id in (
      'all_mixed', 'bible_quiz', 'general_knowledge', 'naija_culture', 'clan_trivia',
      'mathematics', 'science_physics', 'science_chemistry', 'science_biology',
      'astronomy_space', 'world_geography', 'world_history', 'computing_tech',
      'english_literature', 'business_finance', 'sports_athletics', 'music_film_arts',
      'law_civics', 'logic_puzzles'
    )
  )
);

create index if not exists idx_trc_connections_quiz_duels_expiry
  on public.trc_connections_quiz_duels (expires_at) where status = 'active';
alter table public.trc_connections_quiz_duels enable row level security;
revoke all on public.trc_connections_quiz_duels from public, anon, authenticated;
grant all on public.trc_connections_quiz_duels to service_role;

create table if not exists public.trc_connections_quiz_duel_answers (
  duel_id uuid not null references public.trc_connections_quiz_duels(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  question_id text not null,
  selected_index smallint not null check (selected_index between 0 and 3),
  is_correct boolean not null,
  points_awarded integer not null default 0 check (points_awarded >= 0),
  answered_at timestamptz not null default now(),
  primary key (duel_id, user_id, question_id)
);
create index if not exists idx_trc_connections_quiz_duel_answers_user
  on public.trc_connections_quiz_duel_answers (duel_id, user_id, answered_at);
alter table public.trc_connections_quiz_duel_answers enable row level security;
revoke all on public.trc_connections_quiz_duel_answers from public, anon, authenticated;
grant all on public.trc_connections_quiz_duel_answers to service_role;