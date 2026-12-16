import { describe, expect, it } from "vitest";
import { ArenaServerService, InMemoryArenaStore } from "@/lib/arena/server-service";
import { InMemoryRoomStore } from "./memory-store";
import { PropertyTycoonService } from "./service";
import { InMemoryTournamentStore, TournamentService } from "./tournament-service";

const users = (n: number) => Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`);

function setup() {
  let n = 0;
  const now = 1_800_000_000_000;
  const newId = () => `00000000-0000-4000-9000-${String(++n).padStart(12, "0")}`;
  const rooms = new InMemoryRoomStore();
  const arena = new ArenaServerService(new InMemoryArenaStore());
  const displayNameFor = async (id: string) => `P${id.slice(-2)}`;
  const tycoon = new PropertyTycoonService({ rooms, arena, ledger: null, displayNameFor, now: () => now, newId, newSeed: () => "seed", tokenSecret: "unit-test-secret-0123456789abcdef" });
  const store = new InMemoryTournamentStore();
  const tournaments = new TournamentService({ store, rooms, arena, tycoon, displayNameFor, now: () => now, newId });
  return { tycoon, tournaments, rooms };
}

describe("public client config", () => {
  it("reports real-value OFF when there is no ledger wired (rehearsal path)", () => {
    const { tycoon } = setup();
    expect(tycoon.publicConfig()).toEqual({ enabled: true, realValueEnabled: false });
  });
});

describe("room-by-match view for the play page", () => {
  it("gives a seated player host/ready flags and hides private rooms from strangers", async () => {
    const { tycoon } = setup();
    const [host, guest, stranger] = users(3);
    const created = await tycoon.createRoom(host, { visibility: "private", mode: "FRIENDLY", maxPlayers: 4 });
    if (!created.ok) throw new Error(created.message);
    await tycoon.joinRoom(guest, { code: created.room.code! });
    await tycoon.setReady(host, created.room.id, true);
    await tycoon.setReady(guest, created.room.id, true);
    const started = await tycoon.startRoom(host, created.room.id);
    if (!started.ok) throw new Error(started.message);

    const asHost = await tycoon.getRoomViewByMatch(host, false, started.matchId);
    expect(asHost.ok && asHost.viewerIsHost).toBe(true);
    const asGuest = await tycoon.getRoomViewByMatch(guest, false, started.matchId);
    expect(asGuest.ok && asGuest.viewerIsHost).toBe(false);
    const asStranger = await tycoon.getRoomViewByMatch(stranger, false, started.matchId);
    expect(asStranger.ok).toBe(false);
    if (!asStranger.ok) expect(asStranger.status).toBe(404);
    const anon = await tycoon.getRoomViewByMatch(null, false, started.matchId);
    expect(anon.ok).toBe(false);
    const missing = await tycoon.getRoomViewByMatch(host, false, "no-such-match");
    expect(missing.ok).toBe(false);
  });
});

describe("tournament view for the bracket panel", () => {
  it("shows registration state, names, and ONLY the viewer's own table room", async () => {
    const { tournaments } = setup();
    const ids = users(6);
    const c = await tournaments.create("staff", true, { title: "View Cup" });
    if (!c.ok) throw new Error("create");

    const open = await tournaments.view(ids[0], c.tournament.id);
    expect(open.ok && open.tournament.status).toBe("registration");
    expect(open.ok && open.tournament.viewerRegistered).toBe(false);

    for (const id of ids) await tournaments.register(id, c.tournament.id);
    const reg = await tournaments.view(ids[0], c.tournament.id);
    expect(reg.ok && reg.tournament.viewerRegistered).toBe(true);
    expect(reg.ok && reg.tournament.entrants).toBe(6);

    await tournaments.start("staff", true, c.tournament.id);
    const mine = await tournaments.view(ids[0], c.tournament.id);
    if (!mine.ok) throw new Error("view");
    expect(mine.tournament.viewerRoomId).toBeTruthy();
    expect(mine.tournament.tables.length).toBe(2);
    expect(mine.tournament.tables[0].players.every((p) => p.name.startsWith("P"))).toBe(true);
    // No user ids or room ids leak in the table rows.
    expect(JSON.stringify(mine.tournament.tables)).not.toMatch(/00000000-0000-4000/);

    const anon = await tournaments.view(null, c.tournament.id);
    expect(anon.ok && anon.tournament.viewerRoomId).toBeNull();
    const none = await tournaments.view(ids[0], "missing");
    expect(none.ok).toBe(false);
  });
});
