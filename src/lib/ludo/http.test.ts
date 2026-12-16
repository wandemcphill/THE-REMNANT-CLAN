import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let currentUser: string | null = null;
vi.mock("@/lib/arena/http-handlers", () => ({
  resolveNextRequestArenaAuth: async () => ({ userId: currentUser, isStaff: false }),
}));

import { GET as configGet } from "@/app/api/ludo/config/route";
import { POST as queuePost, GET as queueGet } from "@/app/api/ludo/queue/route";
import { POST as roomsPost, GET as roomsGet } from "@/app/api/ludo/rooms/route";
import { POST as roomActionPost } from "@/app/api/ludo/rooms/[roomId]/[action]/route";
import { POST as actionsPost } from "@/app/api/ludo/matches/[matchId]/actions/route";
import { POST as themesPost } from "@/app/api/ludo/themes/route";
import { setLudoRuntimeForTests } from "./http";
import { setup, type Ctx } from "./test-kit";

const post = (path: string, body: unknown) =>
  new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const get = (path: string) => new Request(`http://localhost${path}`);

function install(ctx: Ctx) {
  setLudoRuntimeForTests({
    store: ctx.store,
    matches: ctx.matches,
    matchmaking: ctx.mm,
    rooms: ctx.rooms,
    tournaments: ctx.tournaments,
    themes: ctx.themes,
    ledger: ctx.ledger,
  });
}

describe("ludo http layer", () => {
  beforeEach(() => {
    process.env.TRC_LUDO_ENABLED = "1";
    delete process.env.TRC_ARENA_DB_ENABLED;
    currentUser = null;
  });
  afterEach(() => {
    setLudoRuntimeForTests(null);
    delete process.env.TRC_LUDO_ENABLED;
  });

  it("answers 503 (not a crash) when the feature flag is off", async () => {
    process.env.TRC_LUDO_ENABLED = "0";
    currentUser = "u1";
    const res = await queueGet(get("/api/ludo/queue"));
    expect(res.status).toBe(503);
    const cfg = await (await configGet(get("/api/ludo/config"))).json();
    expect(cfg).toMatchObject({ ok: true, enabled: false });
  });

  it("requires sign-in for every player route", async () => {
    install(setup());
    expect((await queueGet(get("/api/ludo/queue"))).status).toBe(401);
    expect((await roomsGet(get("/api/ludo/rooms"))).status).toBe(401);
    expect((await themesPost(post("/api/ludo/themes", { action: "equip" }))).status).toBe(401);
  });

  it("queues two players over HTTP and rejects unknown queue actions and bad JSON", async () => {
    const ctx = setup();
    install(ctx);
    currentUser = ctx.users[0].id;
    const a = await (await queuePost(post("/api/ludo/queue", { action: "join", rulesetId: "classic", playerCount: 2 }))).json();
    expect(a).toMatchObject({ ok: true, status: { state: "queued" } });
    currentUser = ctx.users[1].id;
    const b = await (await queuePost(post("/api/ludo/queue", { action: "join", rulesetId: "classic", playerCount: 2 }))).json();
    expect(b).toMatchObject({ ok: true, status: { state: "matched" } });
    expect((await queuePost(post("/api/ludo/queue", { action: "nope" }))).status).toBe(400);
    const bad = await queuePost(new Request("http://localhost/api/ludo/queue", { method: "POST", body: "{not json" }));
    expect(bad.status).toBe(400);
  });

  it("returns the service error code and status for invalid room input", async () => {
    const ctx = setup();
    install(ctx);
    currentUser = ctx.users[0].id;
    const res = await roomsPost(post("/api/ludo/rooms", { name: "", rulesetId: "classic", playerCount: 2 }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, code: "BAD_NAME" });
  });

  it("only exposes known room actions", async () => {
    const ctx = setup();
    install(ctx);
    currentUser = ctx.users[0].id;
    const res = await roomActionPost(post("/api/ludo/rooms/x/explode", {}), { params: Promise.resolve({ roomId: "x", action: "explode" }) });
    expect(res.status).toBe(404);
  });

  it("rejects malformed match actions before they reach the engine", async () => {
    const ctx = setup();
    install(ctx);
    currentUser = ctx.users[0].id;
    const res = await actionsPost(post("/api/ludo/matches/m1/actions", { type: "drop_tables" }), { params: Promise.resolve({ matchId: "m1" }) });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});
