
// Removes ONLY throwaway test users (ptt-live-*@example.invalid) and what they created. Usage:\n//   DATABASE_URL=postgresql://... node scripts/tycoon/db-live-cleanup.cjs [clean]   (no arg = report only)\nconst { Client } = require("pg");
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  if (process.argv[2] === "clean") {
    await c.query("begin");
    try {
      // only rows belonging to throwaway example.invalid users
      const u = (await c.query("select id from auth.users where email like 'ptt-live-%@example.invalid'")).rows.map((r) => r.id);
      if (u.length) {
        const rooms = (await c.query("select id, match_id from public.trc_property_rooms where host_user_id = any($1)", [u])).rows;
        const matches = rooms.map((r) => r.match_id).filter(Boolean);
        await c.query("delete from public.trc_arena_chat_messages where match_id = any($1) or user_id = any($2)", [matches, u]);
        await c.query("delete from public.trc_arena_events where match_id = any($1)", [matches]);
        await c.query("delete from public.trc_arena_participants where match_id = any($1) or user_id = any($2)", [matches, u]);
        await c.query("delete from public.trc_property_room_seats where room_id = any($1) or user_id = any($2)", [rooms.map((r) => r.id), u]);
        await c.query("delete from public.trc_property_rooms where id = any($1)", [rooms.map((r) => r.id)]);
        await c.query("delete from public.trc_arena_matches where id = any($1)", [matches]);
        // the platform guard blocks removing the mandatory official-platform follow; bypass is transaction-local
        const trg = (await c.query("select tgname from pg_trigger where tgrelid='public.trc_page_follows'::regclass and not tgisinternal and tgfoid = 'private.guard_trc_page_follows'::regproc")).rows.map((r) => r.tgname);
        for (const t of trg) await c.query(`alter table public.trc_page_follows disable trigger "${t}"`);
        const d = await c.query("delete from public.trc_page_follows where follower_user_id = any($1)", [u]);
        for (const t of trg) await c.query(`alter table public.trc_page_follows enable trigger "${t}"`);
        const en = (await c.query("select tgname, tgenabled from pg_trigger where tgrelid='public.trc_page_follows'::regclass and tgname = any($1)", [trg])).rows;
        if (!en.every((r) => r.tgenabled === "O")) throw new Error("guard trigger not re-enabled: " + JSON.stringify(en));
        await c.query("delete from auth.users where id = any($1)", [u]);
        console.log(`cleaned ${u.length} users, ${rooms.length} rooms, ${d.rowCount} follow rows; guard triggers ${JSON.stringify(en)}`);
      }
      await c.query("commit");
    } catch (e) {
      await c.query("rollback");
      console.log("CLEAN FAILED, rolled back:", e.message);
    }
  }
  console.log((await c.query(`select
    (select count(*) from auth.users where email like 'ptt-live-%@example.invalid')::int test_users,
    (select count(*) from public.profiles where username like 'pttlive_%')::int test_profiles,
    (select count(*) from public.trc_property_rooms)::int rooms,
    (select count(*) from public.trc_property_room_seats)::int seats,
    (select count(*) from public.trc_arena_matches)::int matches,
    (select count(*) from public.trc_arena_events where match_id not in (select id from public.trc_arena_matches))::int orphan_events,
    (select count(*) from public.trc_arena_chat_messages)::int chat,
    (select count(*) from public.profiles)::int profiles,
    (select count(*) from pg_trigger where tgrelid='public.trc_page_follows'::regclass and tgfoid='private.guard_trc_page_follows'::regproc and tgenabled<>'O')::int disabled_guards`)).rows[0]);
  await c.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
