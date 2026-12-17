// LIVE database pass for Property Tycoon (service layer + Supabase stores). Skipped unless PTT_LIVE=1.
// Uses throwaway users (example.invalid) and Friendly rooms only (no money). Cleans up everything it creates.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import fs from "node:fs";

const LIVE = process.env.PTT_LIVE === "1";
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
const TRACK = process.env.PTT_TRACK_FILE as string;

const created = { users: [] as string[], rooms: [] as string[], matches: [] as string[] };
function persistTrack() {
  if (TRACK) fs.writeFileSync(TRACK, JSON.stringify(created));
}

describe.skipIf(!LIVE)("property tycoon against the live database", () => {
  let db: SupabaseClient;
  const users: Record<"A" | "B" | "C", string> = { A: "", B: "", C: "" };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let svc: any, chat: any;
  let roomId = "";
  let matchId = "";
  const tokens: Record<string, string> = {};

  beforeAll(async () => {
    db = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    for (const k of ["A", "B", "C"] as const) {
      const email = `ptt-live-${k.toLowerCase()}-${Date.now().toString(36)}@example.invalid`;
      const { data, error } = await db.auth.admin.createUser({
        email, password: crypto.randomUUID() + "Aa1!", email_confirm: true,
        user_metadata: { username: `pttlive_${k.toLowerCase()}_${Date.now().toString(36)}`, display_name: `PTT Live ${k}` },
      });
      if (error || !data.user) throw new Error("createUser failed: " + error?.message);
      users[k] = data.user.id;
      created.users.push(data.user.id);
      persistTrack();
    }
    const http = await import("./http");
    svc = http.getRuntimeTycoonService();
    chat = http.getRuntimeChatService();
  }, 120_000);

  afterAll(async () => {
    if (!db) return;
    // chat, events, participants, matches, rooms/seats, users (profiles cascade)
    for (const m of created.matches) {
      await db.from("trc_arena_chat_messages").delete().eq("match_id", m);
      await db.from("trc_arena_events").delete().eq("match_id", m);
      await db.from("trc_arena_participants").delete().eq("match_id", m);
    }
    for (const r of created.rooms) {
      await db.from("trc_property_room_seats").delete().eq("room_id", r);
      await db.from("trc_property_rooms").delete().eq("id", r);
    }
    for (const m of created.matches) await db.from("trc_arena_matches").delete().eq("id", m);
    for (const u of created.users) await db.auth.admin.deleteUser(u);
  }, 120_000);

  it("feature is enabled and real-value stays off", () => {
    expect(svc.publicConfig().enabled).toBe(true);
    expect(svc.publicConfig().realValueEnabled).toBe(false);
  });

  it("creates a public Friendly room through the Supabase room store", async () => {
    const r = await svc.createRoom(users.A, { visibility: "public" });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    roomId = r.room.id;
    created.rooms.push(roomId);
    persistTrack();
    tokens[users.A] = r.session.seatToken;
    const { data } = await db.from("trc_property_rooms").select("*").eq("id", roomId).single();
    expect(data.status).toBe("lobby");
    expect(data.mode).toBe("FRIENDLY");
    expect(data.entry_trc).toBe(0);
  });

  it("stores only the seat-token HASH, never the token", async () => {
    const { data } = await db.from("trc_property_room_seats").select("*").eq("room_id", roomId).eq("user_id", users.A).single();
    expect(data.session_token_hash).toBeTruthy();
    expect(data.session_token_hash).not.toContain(tokens[users.A]);
    expect(JSON.stringify(data)).not.toContain(tokens[users.A]);
  });

  it("lists the public room; join + ready work; the room is visible", async () => {
    const list = await svc.listPublicRooms();
    expect(list.some((x: { id: string }) => x.id === roomId)).toBe(true);
    const j = await svc.joinRoom(users.B, { roomId });
    expect(j.ok, JSON.stringify(j)).toBe(true);
    tokens[users.B] = j.session.seatToken;
    const rdy = await svc.setReady(users.B, roomId, true);
    expect(rdy.ok, JSON.stringify(rdy)).toBe(true);
  });

  it("a user cannot hold two active seats", async () => {
    const r2 = await svc.createRoom(users.B, { visibility: "public" });
    expect(r2.ok).toBe(false);
  });

  it("only the host can start; a second start loses; start creates a property_tycoon arena match", async () => {
    const notHost = await svc.startRoom(users.B, roomId);
    expect(notHost.ok).toBe(false);
    const s = await svc.startRoom(users.A, roomId);
    expect(s.ok, JSON.stringify(s)).toBe(true);
    matchId = s.matchId;
    created.matches.push(matchId);
    persistTrack();
    // A repeat start by the host is idempotent by design: it returns the SAME match, never a second one.
    const again = await svc.startRoom(users.A, roomId);
    expect(again.ok && again.matchId).toBe(matchId);
    const { data: m0 } = await db.from("trc_arena_matches").select("game_type,status,authoritative_state,public_projection").eq("id", matchId).single(); const m = m0!;
    expect(m.game_type).toBe("property_tycoon");
    const { data: room0 } = await db.from("trc_property_rooms").select("status,match_id").eq("id", roomId).single(); const room = room0!;
    expect(room.match_id).toBe(matchId);
    expect(room.status).toBe("in_progress");
    // Tycoon matches are registered without trc_arena_participants rows; the room seats are the source of truth
    // (the chat RLS reads seats via private.ptt_user_plays_match, migration 20261341).
    const { data: seats } = await db.from("trc_property_room_seats").select("user_id").eq("room_id", roomId).is("left_at", null);
    expect((seats ?? []).map((p: { user_id: string }) => p.user_id).sort()).toEqual([users.A, users.B].sort());
    // the public projection must never carry the RNG seed
    expect(JSON.stringify(m.public_projection ?? {})).not.toMatch(/seed/i);
  });

  it("snapshots work for both players and never leak the seed or token hashes", async () => {
    const snap = await svc.snapshotFor(matchId, users.A, 0);
    expect(snap.ok, JSON.stringify(snap)).toBe(true);
    expect(snap.role).toBe("player");
    const text = JSON.stringify(snap);
    expect(text).not.toMatch(/"seed"|session_token_hash|seatToken/i);
    (globalThis as { __cur?: string }).__cur = snap.snapshot.currentPlayerId;
  });

  it("intents require the server-issued seat token; wrong/missing tokens are rejected", async () => {
    const cur = (globalThis as { __cur?: string }).__cur as string;
    const other = cur === users.A ? users.B : users.A;
    const missing = await svc.submitIntent(cur, matchId, { type: "ROLL_DICE", clientActionId: "live-missing", seatToken: null });
    expect(missing.ok === false && missing.code).toBe("BAD_SEAT_TOKEN");
    const foreign = await svc.submitIntent(cur, matchId, { type: "ROLL_DICE", clientActionId: "live-foreign", seatToken: tokens[other] });
    expect(foreign.ok === false && foreign.code).toBe("BAD_SEAT_TOKEN");
  });

  it("a valid ROLL_DICE persists to the DB, bumps the sequence, and duplicates are deduplicated", async () => {
    const cur = (globalThis as { __cur?: string }).__cur as string;
    const first = await svc.submitIntent(cur, matchId, { type: "ROLL_DICE", clientActionId: "live-roll-1", seatToken: tokens[cur] });
    expect(first.ok, JSON.stringify(first)).toBe(true);
    const second = await svc.submitIntent(cur, matchId, { type: "ROLL_DICE", clientActionId: "live-roll-1", seatToken: tokens[cur] });
    expect(second.ok && second.deduplicated).toBe(true);
    const { data: m0 } = await db.from("trc_arena_matches").select("current_seq").eq("id", matchId).single(); const m = m0!;
    expect(Number(m.current_seq)).toBeGreaterThan(0);
    const { count } = await db.from("trc_arena_events").select("*", { count: "exact", head: true }).eq("match_id", matchId);
    expect(count ?? 0).toBeGreaterThan(0);
  });

  it("a non-player (spectator) can watch a public match but cannot act", async () => {
    const snap = await svc.snapshotFor(matchId, users.C, 0);
    expect(snap.ok, JSON.stringify(snap)).toBe(true);
    expect(snap.role).toBe("spectator");
    expect(JSON.stringify(snap)).not.toMatch(/"seed"|seatToken|session_token_hash/i);
    const act = await svc.submitIntent(users.C, matchId, { type: "ROLL_DICE", clientActionId: "live-spec", seatToken: tokens[users.A] });
    expect(act.ok).toBe(false);
  });

  it("heartbeat succeeds for a seated player", async () => {
    const hb = await svc.heartbeat(users.A, matchId, tokens[users.A]);
    expect(hb.ok, JSON.stringify(hb)).toBe(true);
  });

  it("chat is role-split in the real table: players vs spectators never mix", async () => {
    const p = await chat.post(users.A, matchId, { body: "players-only hello" });
    expect(p.ok, JSON.stringify(p)).toBe(true);
    const s = await chat.post(users.C, matchId, { body: "spectator hello" });
    expect(s.ok, JSON.stringify(s)).toBe(true);
    const wrong = await chat.post(users.C, matchId, { channel: "players", body: "sneak" });
    expect(wrong.ok).toBe(false);
    const playerRead = await chat.read(users.B, matchId, {});
    const specRead = await chat.read(users.C, matchId, {});
    expect(playerRead.channel).toBe("players");
    expect(specRead.channel).toBe("spectators");
    const pText = JSON.stringify(playerRead.messages);
    const sText = JSON.stringify(specRead.messages);
    expect(pText).toContain("players-only hello");
    expect(pText).not.toContain("spectator hello");
    expect(sText).toContain("spectator hello");
    expect(sText).not.toContain("players-only hello");
    const { data: rows } = await db.from("trc_arena_chat_messages").select("channel,body").eq("match_id", matchId);
    expect((rows ?? []).find((r: { body: string }) => r.body === "players-only hello")?.channel).toBe("players");
    expect((rows ?? []).find((r: { body: string }) => r.body === "spectator hello")?.channel).toBe("spectators");
  });

  it("reconnect revokes the old token and issues a new one", async () => {
    const rc = await svc.reconnect(users.B, matchId);
    expect(rc.ok, JSON.stringify(rc)).toBe(true);
    const old = await svc.heartbeat(users.B, matchId, tokens[users.B]);
    expect(old.ok).toBe(false);
    const fresh = await svc.heartbeat(users.B, matchId, rc.session.seatToken);
    expect(fresh.ok).toBe(true);
  });

  it("real-value rooms are refused while the flag is off, and nothing touches the ledger", async () => {
    const r = await svc.createRoom(users.C, { visibility: "public", mode: "CAPITALIST", entryTrc: 10 });
    expect(r.ok).toBe(false);
    const { count } = await db.from("trc_property_ledger_refs").select("*", { count: "exact", head: true });
    expect(count ?? 0).toBe(0);
  });

  it("processDue runs against the real stores without error", async () => {
    const r = await svc.processDue();
    expect(typeof r.ticked).toBe("number");
  });
});
