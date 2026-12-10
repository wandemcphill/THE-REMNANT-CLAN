// Validates the Arena atomic-commit RPC draft against the disposable expansion replay DB.
// The Realtime function is stubbed locally; no Supabase project or remote endpoint is contacted.
import fs from "node:fs";
import pg from "pg";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
const parsed = new URL(url);
if (!["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)) {
  throw new Error("refusing non-loopback database");
}
const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
if (dbName !== "trc_exp") throw new Error(`refusing database ${dbName}; expected trc_exp`);

const sql = fs.readFileSync("docs/expansion/002_arena_atomic_realtime_draft.sql", "utf8");
const c = new pg.Client({ connectionString: url });
await c.connect();

const matchId = "11111111-1111-4111-8111-111111111111";
try {
  await c.query(`
    do $$ begin
      create role anon nologin;
    exception when duplicate_object then null; end $$;
    do $$ begin
      create role authenticated nologin;
    exception when duplicate_object then null; end $$;
    do $$ begin
      create role service_role nologin bypassrls;
    exception when duplicate_object then null; end $$;
    alter role service_role bypassrls;
    create schema if not exists realtime;
    grant usage on schema realtime to public;
    create table if not exists public.trc_test_broadcast_capture (
      id bigserial primary key,
      payload jsonb not null,
      event_name text not null,
      topic text not null,
      is_private boolean not null
    );
    create or replace function realtime.send(
      p_payload jsonb, p_event text, p_topic text, p_private boolean
    ) returns void
    language plpgsql
    as $fn$
    begin
      if current_setting('trc.test_realtime_failure', true) = 'on' then
        raise exception 'simulated Realtime daily partition unavailable';
      end if;
      insert into public.trc_test_broadcast_capture(payload,event_name,topic,is_private)
      values (p_payload,p_event,p_topic,p_private);
    end
    $fn$;
    grant execute on function realtime.send(jsonb,text,text,boolean) to public;
    grant all on public.trc_test_broadcast_capture to service_role;
    grant usage, select on sequence public.trc_test_broadcast_capture_id_seq to service_role;
    grant select, insert, update on public.trc_arena_matches, public.trc_arena_events to service_role;
  `);

  await c.query(sql);

  const event = (seq, key) => ({
    tournament_id: null,
    game_type: "quiz_arena",
    event_type: seq === 1 ? "match.started" : "round.completed",
    seq,
    occurred_at: "2026-12-10T12:00:00.000Z",
    visible_at: "2026-12-10T12:00:00.000Z",
    visibility: "public",
    idempotency_key: key,
    public_payload: { publicScore: seq * 100 },
    visual_hints: null,
  });
  const match = (seq) => ({
    id: matchId,
    tournament_id: null,
    game_type: "quiz_arena",
    status: "live",
    broadcast_delay_ms: 0,
    current_seq: seq,
    round: seq,
    winner_user_id: null,
    authoritative_state: { engine: { phase: "live", hiddenAnswer: "do-not-broadcast" }, processedActions: {} },
    completed_at: null,
  });

  await c.query("set role service_role");
  const created = await c.query(
    "select public.trc_arena_commit_match($1, null, $2::jsonb, $3::jsonb, true) as seq",
    [matchId, JSON.stringify(match(1)), JSON.stringify([event(1, "arena-test-event-1")])]
  );
  if (Number(created.rows[0].seq) !== 1) throw new Error("create RPC returned wrong sequence");

  const persisted = await c.query(
    "select current_seq, authoritative_state from public.trc_arena_matches where id = $1",
    [matchId]
  );
  const events = await c.query(
    "select seq, idempotency_key from public.trc_arena_events where match_id = $1 order by seq",
    [matchId]
  );
  if (Number(persisted.rows[0]?.current_seq) !== 1 || events.rowCount !== 1) {
    throw new Error("match state and initial events were not committed together");
  }

  const signal = await c.query(
    "select payload,event_name,topic,is_private from public.trc_test_broadcast_capture order by id desc limit 1"
  );
  if (
    signal.rowCount !== 1 ||
    signal.rows[0].event_name !== "arena_state_changed" ||
    signal.rows[0].topic !== `arena:${matchId}:public` ||
    signal.rows[0].is_private !== false ||
    Object.keys(signal.rows[0].payload).join(",") !== "match_id"
  ) {
    throw new Error("Realtime signal exposed unexpected data or wrong topic");
  }
  if (JSON.stringify(persisted.rows[0].authoritative_state).includes("do-not-broadcast")) {
    // The private authoritative state is expected in the database; only the broadcast payload is restricted.
    if (JSON.stringify(signal.rows[0].payload).includes("do-not-broadcast")) {
      throw new Error("private engine state leaked into Realtime payload");
    }
  }

  await c.query("select set_config('trc.test_realtime_failure', 'on', false)");
  const updated = await c.query(
    "select public.trc_arena_commit_match($1, 1, $2::jsonb, $3::jsonb, false) as seq",
    [matchId, JSON.stringify(match(2)), JSON.stringify([event(2, "arena-test-event-2")])]
  );
  if (Number(updated.rows[0].seq) !== 2) throw new Error("Realtime failure rolled back durable match update");

  let staleRejected = false;
  try {
    await c.query(
      "select public.trc_arena_commit_match($1, 1, $2::jsonb, $3::jsonb, false)",
      [matchId, JSON.stringify(match(3)), JSON.stringify([event(3, "arena-test-event-stale")])]
    );
  } catch (error) {
    staleRejected = error.code === "40001" && String(error.message).includes("TRC_ARENA_STALE_STATE");
  }
  if (!staleRejected) throw new Error("stale concurrent write was not rejected");

  const finalState = await c.query(
    "select current_seq from public.trc_arena_matches where id = $1",
    [matchId]
  );
  const finalEvents = await c.query(
    "select count(*)::int as count from public.trc_arena_events where match_id = $1",
    [matchId]
  );
  if (Number(finalState.rows[0].current_seq) !== 2 || Number(finalEvents.rows[0].count) !== 2) {
    throw new Error("stale write changed the committed state or event history");
  }

  console.log("PASS  atomic create persists match state and initial events");
  console.log("PASS  Realtime publishes an opaque state-change invalidation only");
  console.log("PASS  Realtime delivery failure does not roll back durable match state");
  console.log("PASS  optimistic sequence check rejects stale concurrent updates");
  console.log("ALL ARENA ATOMIC/REALTIME CHECKS PASSED");
} finally {
  await c.end();
}
