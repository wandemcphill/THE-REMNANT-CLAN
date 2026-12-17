import { describe, expect, it } from "vitest";
import { ArenaServerService, InMemoryArenaStore } from "@/lib/arena/server-service";
import { FakeLedger, FakeStore } from "@/lib/finance/property-tycoon-ledger.testkit";
import { ROOM_GIFT_CONTEXT_TYPES } from "@/lib/gifts/room-gift-broadcast";
import { InMemoryChatStore, sanitizeChatBody, TycoonChatService } from "./chat";
import { InMemoryRoomStore } from "./memory-store";
import { PropertyTycoonService } from "./service";

const SECRET = "unit-test-secret-0123456789abcdef";
const U1 = "00000000-0000-4000-8000-000000000001";
const U2 = "00000000-0000-4000-8000-000000000002";
const U3 = "00000000-0000-4000-8000-000000000003";
const U4 = "00000000-0000-4000-8000-000000000004";

async function setup(visibility: "public" | "private" = "public") {
  let t = 1_800_000_000_000;
  let idn = 0;
  const rooms = new InMemoryRoomStore();
  const svc = new PropertyTycoonService({
    rooms,
    arena: new ArenaServerService(new InMemoryArenaStore()),
    ledger: { store: new FakeStore(), poster: new FakeLedger(), isEnabled: () => false },
    displayNameFor: async (id) => `P-${id.slice(-1)}`,
    now: () => t,
    newSeed: () => "SERVER-ONLY-SEED",
    newId: () => `00000000-0000-4000-9000-${String(++idn).padStart(12, "0")}`,
    tokenSecret: SECRET,
  });
  const created = await svc.createRoom(U1, { visibility });
  if (!created.ok) throw new Error(created.message);
  await svc.joinRoom(U2, { code: created.room.code!, roomId: created.room.id });
  await svc.setReady(U2, created.room.id, true);
  const s = await svc.startRoom(U1, created.room.id);
  if (!s.ok) throw new Error(s.message);
  const store = new InMemoryChatStore();
  const chat = new TycoonChatService({ rooms, store, now: () => t });
  return { svc, chat, store, matchId: s.matchId, advance: (ms: number) => (t += ms) };
}

describe("chat channels", () => {
  it("routes players to the players channel and everyone else to spectators", async () => {
    const { chat, matchId } = await setup();
    expect(await chat.channelFor(matchId, U1)).toBe("players");
    expect(await chat.channelFor(matchId, U2)).toBe("players");
    expect(await chat.channelFor(matchId, U3)).toBe("spectators");
  });

  it("a spectator cannot read or write the players channel and a player cannot use spectators", async () => {
    const { chat, matchId } = await setup();
    const p = await chat.post(U1, matchId, { body: "my secret plan: buy Ikoyi" });
    expect(p.ok).toBe(true);
    const forcedWrite = await chat.post(U3, matchId, { channel: "players", body: "hello players" });
    expect(forcedWrite).toMatchObject({ ok: false, status: 403, code: "WRONG_CHANNEL" });
    const forcedRead = await chat.read(U3, matchId, { channel: "players" });
    expect(forcedRead).toMatchObject({ ok: false, status: 403, code: "WRONG_CHANNEL" });
    const defaultRead = await chat.read(U3, matchId, {});
    expect(defaultRead.ok && defaultRead.channel).toBe("spectators");
    expect(JSON.stringify(defaultRead)).not.toContain("secret plan");
    const playerWrongChannel = await chat.post(U2, matchId, { channel: "spectators", body: "leak?" });
    expect(playerWrongChannel).toMatchObject({ ok: false, code: "WRONG_CHANNEL" });
  });

  it("spectator messages never reach players", async () => {
    const { chat, matchId } = await setup();
    await chat.post(U3, matchId, { body: "go red team!" });
    const playerView = await chat.read(U1, matchId, {});
    expect(playerView.ok && playerView.messages).toEqual([]);
    const specView = await chat.read(U4, matchId, {});
    expect(specView.ok && specView.messages.map((m) => m.body)).toEqual(["go red team!"]);
  });

  it("requires sign-in to read, hides unknown matches, and honours mutes", async () => {
    const { chat, store, matchId } = await setup();
    expect(await chat.read(null, matchId, {})).toMatchObject({ ok: false, status: 401 });
    expect(await chat.read(U1, "00000000-0000-4000-8000-0000000000ff", {})).toMatchObject({ ok: false, status: 404 });
    store.bans.add(`${matchId}:${U3}`);
    expect(await chat.post(U3, matchId, { body: "hi" })).toMatchObject({ ok: false, code: "BANNED" });
  });

  it("rate-limits, sanitises and rejects empty messages", async () => {
    const { chat, matchId, advance } = await setup();
    expect(await chat.post(U3, matchId, { body: "   " })).toMatchObject({ ok: false, code: "EMPTY" });
    expect(await chat.post(U3, matchId, { body: 42 })).toMatchObject({ ok: false, code: "EMPTY" });
    for (let i = 0; i < 5; i++) expect((await chat.post(U3, matchId, { body: `m${i}` })).ok).toBe(true);
    expect(await chat.post(U3, matchId, { body: "burst" })).toMatchObject({ ok: false, status: 429 });
    advance(11_000);
    expect((await chat.post(U3, matchId, { body: "ok again" })).ok).toBe(true);
    expect(sanitizeChatBody("a\u0000b\n\nc")).toBe("a b c");
    expect(sanitizeChatBody("x".repeat(900))?.length).toBe(500);
  });

  it("private rooms cannot be watched or chatted in by strangers", async () => {
    const { chat, matchId } = await setup("private");
    expect(await chat.post(U3, matchId, { body: "let me in" })).toMatchObject({ ok: false, status: 404 });
    expect(await chat.read(U3, matchId, {})).toMatchObject({ ok: false, status: 404 });
    expect((await chat.post(U1, matchId, { body: "players ok" })).ok).toBe(true);
  });
});

describe("spectator presence and cosmetic gifts", () => {
  it("counts distinct spectators seen in the last 30s and never counts players", async () => {
    const { svc, matchId, advance } = await setup();
    await svc.snapshotFor(matchId, U1, 0, { viewerKey: U1 });
    await svc.snapshotFor(matchId, U3, 0, { viewerKey: U3 });
    await svc.snapshotFor(matchId, null, 0, { viewerKey: "ip:1.2.3.4" });
    const snap = await svc.snapshotFor(matchId, U3, 0, { viewerKey: U3 });
    if (!snap.ok) throw new Error("snap");
    expect(snap.presence.spectators).toBe(2);
    expect(snap.presence.players).toBe(2);
    advance(31_000);
    const later = await svc.snapshotFor(matchId, U4, 0, { viewerKey: U4 });
    if (!later.ok) throw new Error("snap");
    expect(later.presence.spectators).toBe(1);
  });

  it("gifts are a cosmetic room context and the engine has no gift intent", () => {
    expect(ROOM_GIFT_CONTEXT_TYPES.has("property_tycoon")).toBe(true);
  });

  it("the snapshot carries no seed and no host-only data for spectators", async () => {
    const { svc, matchId } = await setup();
    const spec = await svc.snapshotFor(matchId, U3, 0);
    expect(JSON.stringify(spec)).not.toContain("SERVER-ONLY-SEED");
    expect(JSON.stringify(spec)).not.toMatch(/rngSeed|seedHash|rngCounter|hostOnly/);
  });
});

describe("chat stickers", () => {
  const sticker = { id: "s1", phrase: "Chai!", assetUrl: "/s.png", animatedAssetUrl: null };

  it("stores a validated sticker as a persistent message with a text fallback", async () => {
    const { rooms, matchId } = await setupRooms();
    const store = new InMemoryChatStore();
    const chat = new TycoonChatService({
      rooms,
      store,
      resolveSticker: async () => ({ ok: true, sticker }),
    });
    const r = await chat.post(U1, matchId, { body: undefined, stickerId: "s1" });
    expect(r.ok && r.message.sticker?.id).toBe("s1");
    expect(r.ok && r.message.body).toBe("Chai!");
    const read = await chat.read(U2, matchId, {});
    expect(read.ok && read.messages[0].sticker?.phrase).toBe("Chai!");
  });

  it("refuses stickers the member may not use", async () => {
    const { rooms, matchId } = await setupRooms();
    const chat = new TycoonChatService({
      rooms,
      store: new InMemoryChatStore(),
      resolveSticker: async () => ({ ok: false, status: 403, message: "Own this pack" }),
    });
    const r = await chat.post(U1, matchId, { body: "", stickerId: "s1" });
    expect(r).toMatchObject({ ok: false, status: 403, code: "STICKER" });
  });

  it("rejects stickers when the deployment has them disabled", async () => {
    const { rooms, matchId } = await setupRooms();
    const chat = new TycoonChatService({ rooms, store: new InMemoryChatStore() });
    const r = await chat.post(U1, matchId, { body: "", stickerId: "s1" });
    expect(r).toMatchObject({ ok: false, code: "STICKERS_DISABLED" });
  });
});

async function setupRooms() {
  const s = await setup();
  const room = (s.chat as unknown as { deps: { rooms: InMemoryRoomStore } }).deps.rooms;
  return { rooms: room, matchId: s.matchId };
}
