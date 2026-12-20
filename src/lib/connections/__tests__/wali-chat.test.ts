import { beforeEach, describe, expect, it } from "vitest";
import { StoreConflictError } from "../store";
import { DAY, HOUR, makeWorld, type World } from "../testing/harness";

let w: World;
beforeEach(async () => { w = await makeWorld(); });

describe("Nikah Wali", () => {
  async function setup() {
    const member = await w.member(2, { pillars: ["love", "nikah"], gender: "woman" });
    const wali = await w.member(50, { skipActivation: true }); // a Wali only needs a TRC account
    const suitor = await w.member(1, { pillars: ["love", "nikah"], gender: "man" });
    return { member, wali, suitor };
  }
  const invite = (member: string, scopes = ["view_approved_profiles", "review_nikah_requests"]) =>
    w.api(member, "POST", "wali/invite", { waliName: "Uncle Bayo", relationship: "Uncle", scopes });

  it("issues a single-use token stored only as a hash", async () => {
    const { member, wali } = await setup();
    const inv = await invite(member);
    expect(inv.status).toBe(200);
    const token = inv.body.token as string;
    expect(JSON.stringify(w.store.all("waliLinks"))).not.toContain(token);
    expect((await w.api(wali, "POST", "wali/accept", { token })).status).toBe(200);
    const other = await w.member(51, { skipActivation: true });
    const reuse = await w.api(other, "POST", "wali/accept", { token });
    expect(reuse.status).toBe(409);
    expect(w.store.all("waliLinks")[0].waliUserId).toBe(wali);
  });

  it("rejects bad, expired, self-issued tokens; a message scope can never be granted", async () => {
    const { member, wali } = await setup();
    expect((await w.api(wali, "POST", "wali/accept", { token: "not-a-real-token-123" })).status).toBe(404);
    expect((await invite(member, ["read_messages"])).body.code).toBe("invalid_scope");
    expect((await invite(member, [])).status).toBe(400);
    const inv = await invite(member);
    expect((await w.api(member, "POST", "wali/accept", { token: inv.body.token })).status).toBe(400); // own wali
    w.advance(8 * DAY);
    expect((await w.api(wali, "POST", "wali/accept", { token: inv.body.token })).status).toBe(410);
  });

  it("enforces scopes: no scope, no data; every access lands in the member-visible audit trail", async () => {
    const { member, wali, suitor } = await setup();
    const inv = await invite(member, ["view_approved_profiles"]);
    await w.ok(wali, "POST", "wali/accept", { token: inv.body.token });
    await w.store.ensureMatch(member, suitor, "nikah", "nikah_like", null);
    const profiles = await w.ok(wali, "GET", `wali/members/${member}/profiles`);
    expect(profiles.data).toHaveLength(1);
    // review scope was not granted
    expect((await w.api(wali, "GET", `wali/members/${member}/requests`)).status).toBe(403);
    expect((await w.api(wali, "GET", `wali/members/${member}/introductions`)).status).toBe(403);
    const mine = await w.ok(member, "GET", "wali");
    expect(mine.audit.map((a: { action: string }) => a.action)).toEqual(expect.arrayContaining(["invited", "accepted", "viewed_profiles"]));
  });

  it("a Wali has no route to private messages and cannot see unlinked members", async () => {
    const { member, wali, suitor } = await setup();
    const inv = await invite(member, ["view_approved_profiles", "review_nikah_requests", "receive_match_milestones", "participate_family_intro_thread"]);
    await w.ok(wali, "POST", "wali/accept", { token: inv.body.token });
    const m = await w.store.ensureMatch(member, suitor, "nikah", "nikah_like", null);
    await w.ok(member, "POST", `matches/${m}/messages`, { body: "private words" });
    expect((await w.api(wali, "GET", `matches/${m}/messages`)).status).toBeGreaterThanOrEqual(403);
    expect((await w.api(wali, "GET", `matches/${m}/chat`)).status).toBeGreaterThanOrEqual(403); // not activated, and not a participant either way
    expect((await w.api(wali, "GET", `wali/members/${suitor}/profiles`)).status).toBe(403);
  });

  it("revocation is immediate; scope updates take effect; milestones go only to scoped Walis", async () => {
    const { member, wali, suitor } = await setup();
    const inv = await invite(member, ["view_approved_profiles", "receive_match_milestones"]);
    await w.ok(wali, "POST", "wali/accept", { token: inv.body.token });
    await w.api(suitor, "POST", "react", { targetId: member, pillar: "nikah", kind: "like" });
    await w.api(member, "POST", "react", { targetId: suitor, pillar: "nikah", kind: "like" });
    expect(w.noticesFor(wali).some((n) => n.title === "Nikah milestone")).toBe(true);
    const link = (await w.ok(member, "GET", "wali")).link;
    await w.ok(member, "PATCH", `wali/${link.id}/scopes`, { scopes: ["view_approved_profiles"] });
    const count = w.noticesFor(wali).length;
    const suitor2 = await w.member(3, { pillars: ["nikah"], gender: "man" });
    await w.api(suitor2, "POST", "react", { targetId: member, pillar: "nikah", kind: "like" });
    await w.api(member, "POST", "react", { targetId: suitor2, pillar: "nikah", kind: "like" });
    expect(w.noticesFor(wali).length).toBe(count);
    await w.ok(member, "POST", `wali/${link.id}/revoke`);
    expect((await w.api(wali, "GET", `wali/members/${member}/profiles`)).status).toBe(403);
  });

  it("allows one live Wali link per member", async () => {
    const { member } = await setup();
    expect((await invite(member)).status).toBe(200);
    expect((await invite(member)).body.code).toBe("wali_exists");
  });
});

describe("Chat (on the existing DM system)", () => {
  async function pair() {
    const a = await w.member(1); const b = await w.member(2);
    const matchId = await w.store.ensureMatch(a, b, "love", "love_like", null);
    return { a, b, matchId };
  }

  it("exchanges text/emoji, and only the two matched members can read or write", async () => {
    const { a, b, matchId } = await pair();
    const c = await w.member(3);
    await w.ok(a, "POST", `matches/${matchId}/messages`, { body: "Hello 😄" });
    await w.ok(b, "POST", `matches/${matchId}/messages`, { body: "Hi!" });
    const list = await w.ok(b, "GET", `matches/${matchId}/messages`);
    expect(list.messages.map((m: { body: string }) => m.body)).toEqual(["Hello 😄", "Hi!"]);
    expect((await w.api(c, "GET", `matches/${matchId}/messages`)).status).toBe(404);
    expect((await w.api(c, "POST", `matches/${matchId}/messages`, { body: "intruder" })).status).toBe(404);
  });

  it("blocks picture and video swaps at the service AND at the store/DB layer", async () => {
    const { a, matchId } = await pair();
    for (const body of ["see [trc-img:abc]", "[trc-vid:xyz]", "look https://x.test/me.jpg", "https://x.test/clip.mp4 ", "data:image/png;base64,AAAA"]) {
      const r = await w.api(a, "POST", `matches/${matchId}/messages`, { body });
      expect(r.status, body).toBe(422);
      expect(r.body.code).toBe("media_not_allowed");
    }
    const threadId = (await w.ok(a, "GET", `matches/${matchId}/chat`)).threadId as string;
    await expect(w.store.postThreadMessage(threadId, a, "hi", { attachment_urls: ["https://x"] }, "text")).rejects.toThrow(/Pictures and videos/);
    await expect(w.store.postThreadMessage(threadId, a, "[trc-img:1]", {}, "text")).rejects.toThrow(/Pictures and videos/);
  });

  it("keeps WhatsApp OFF by default, owner-only, per chat, revocable", async () => {
    const { a, b, matchId } = await pair();
    const c = await w.member(3);
    const other = await w.store.ensureMatch(a, c, "love", "love_like", null);
    let s = await w.ok(b, "GET", `matches/${matchId}/whatsapp`);
    expect(s.theirs.enabled).toBe(false);
    expect(s.theirs.link).toBeNull();
    expect((await w.api(a, "POST", `matches/${matchId}/whatsapp`, { enabled: true })).body.code).toBe("no_number");
    expect((await w.api(a, "POST", "profile/whatsapp", { number: "08012345678" })).status).toBe(400); // must be E.164
    await w.ok(a, "POST", "profile/whatsapp", { number: "+2348012345678" });
    expect((await w.ok(b, "GET", `matches/${matchId}/whatsapp`)).theirs.link).toBeNull(); // saving a number shares nothing
    await w.ok(b, "POST", `matches/${matchId}/whatsapp/request`);
    expect((await w.ok(a, "GET", `matches/${matchId}/whatsapp`)).mine.requestedByThem).toBe(true);
    expect((await w.ok(b, "GET", `matches/${matchId}/whatsapp`)).theirs.link).toBeNull(); // asking is not consent
    await w.ok(a, "POST", `matches/${matchId}/whatsapp`, { enabled: true });
    s = await w.ok(b, "GET", `matches/${matchId}/whatsapp`);
    expect(s.theirs.link).toBe("https://wa.me/2348012345678");
    expect((await w.ok(c, "GET", `matches/${other}/whatsapp`)).theirs.link).toBeNull(); // other chats unaffected
    await w.ok(a, "POST", `matches/${matchId}/whatsapp`, { enabled: false });
    expect((await w.ok(b, "GET", `matches/${matchId}/whatsapp`)).theirs.link).toBeNull();
  });

  it("never exposes the WhatsApp number through profiles, matches or messages; deleting it turns every share off", async () => {
    const { a, b, matchId } = await pair();
    await w.ok(a, "POST", "profile/whatsapp", { number: "+2348012345678" });
    await w.ok(a, "POST", `matches/${matchId}/whatsapp`, { enabled: true });
    const blob = JSON.stringify([
      await w.ok(b, "GET", `profiles/${a}`, undefined, { pillar: "love" }).catch(() => ({})),
      await w.ok(b, "GET", "matches"), await w.ok(b, "GET", `matches/${matchId}/messages`), await w.ok(b, "GET", "discover", undefined, { pillar: "love" }),
    ]);
    expect(blob).not.toContain("2348012345678");
    await w.ok(a, "POST", "profile/whatsapp", { number: null });
    expect((await w.ok(b, "GET", `matches/${matchId}/whatsapp`)).theirs.enabled).toBe(false);
  });

  it("refuses pasted WhatsApp links so the toggle is the only path", async () => {
    const { a, matchId } = await pair();
    expect((await w.api(a, "POST", `matches/${matchId}/messages`, { body: "chat me https://wa.me/2348012345678" })).body.code).toBe("whatsapp_link_blocked");
  });

  it("closes the chat on unmatch and on block, and blocks reopen", async () => {
    const { a, b, matchId } = await pair();
    await w.ok(a, "POST", `matches/${matchId}/unmatch`);
    expect((await w.api(b, "POST", `matches/${matchId}/messages`, { body: "still there?" })).status).toBe(409);
    const m2 = await w.store.ensureMatch(a, b, "friends", "friends_like", null);
    await w.ok(b, "POST", "blocks", { targetId: a });
    expect((await w.api(a, "POST", `matches/${m2}/messages`, { body: "hello" })).status).toBeGreaterThanOrEqual(400);
  });

  it("suggests openers and questions from DISCLOSED interests only, as tappable chips", async () => {
    const a = await w.member(1, { interests: ["football", "jollof"] });
    const b = await w.member(2, { interests: ["football", "chess"], religion: "Islam", discloseReligion: false });
    const matchId = await w.store.ensureMatch(a, b, "love", "love_like", null);
    const s = await w.ok(a, "GET", `matches/${matchId}/suggestions`);
    const all = JSON.stringify(s);
    expect(all).toMatch(/football/i);
    expect(all).not.toMatch(/Islam|muslim/i);
    expect(Array.isArray(s.openers) && s.openers.length > 0).toBe(true);
    expect(s.openers[0]).toEqual(expect.objectContaining({ id: expect.any(String), text: expect.any(String) }));
  });

  it("rate-limits message bursts", async () => {
    const { a, matchId } = await pair();
    let limited = false;
    for (let k = 0; k < 45; k++) {
      const r = await w.api(a, "POST", `matches/${matchId}/messages`, { body: `m${k}` });
      if (r.status === 429) { limited = true; break; }
    }
    expect(limited).toBe(true);
    w.advance(61_000);
    expect((await w.api(a, "POST", `matches/${matchId}/messages`, { body: "later" })).status).toBe(200);
  });
});

describe("In-chat quiz / game challenges", () => {
  async function pair() {
    const a = await w.member(1); const b = await w.member(2);
    return { a, b, matchId: await w.store.ensureMatch(a, b, "love", "love_like", null) };
  }
  const propose = (a: string, matchId: string) => w.api(a, "POST", `matches/${matchId}/challenges`, { gameType: "quiz_arena", mode: "duel", message: "Quiz me!" });

  it("proposes from the chat, creates the platform challenge, posts a card and notifies the other member", async () => {
    const { a, b, matchId } = await pair();
    expect((await w.ok(a, "GET", "challenge-games")).games.some((g: { gameType: string }) => g.gameType === "quiz_arena")).toBe(true);
    const r = await propose(a, matchId);
    expect(r.status).toBe(200);
    expect(w.challengeLog).toHaveLength(1);
    expect(w.challengeLog[0].input).toMatchObject({ creatorId: a, targetUserId: b, gameType: "quiz_arena" });
    const msgs = await w.ok(b, "GET", `matches/${matchId}/messages`);
    expect(msgs.messages.some((m: { kind: string; card: unknown }) => m.kind === "system" && m.card)).toBe(true);
    expect(w.noticesFor(b).some((n) => n.contextType === "connections_challenge")).toBe(true);
  });

  it("only the challenged member can accept, and accept hands back the existing platform accept path", async () => {
    const { a, b, matchId } = await pair();
    const id = (await propose(a, matchId)).body.id as string;
    expect((await w.api(a, "POST", `matches/${matchId}/challenges/${id}/accept`)).status).toBe(403);
    const acc = await w.ok(b, "POST", `matches/${matchId}/challenges/${id}/accept`);
    expect(acc.acceptPath).toMatch(/^\/api\/challenges\/tok-ch-1\/accept$/);
    expect((await w.api(b, "POST", `matches/${matchId}/challenges/${id}/accept`)).status).toBe(409); // already accepted
  });

  it("allows a single open challenge per chat; decline/cancel free the slot and cancel the platform challenge", async () => {
    const { a, b, matchId } = await pair();
    const id = (await propose(a, matchId)).body.id as string;
    expect((await propose(a, matchId)).body.code).toBe("challenge_open");
    await w.ok(b, "POST", `matches/${matchId}/challenges/${id}/decline`);
    expect(w.challengeLog[0].status).toBe("cancelled");
    expect((await propose(b, matchId)).status).toBe(200);
  });

  it("expires after 24 hours, and unmatching cancels what is waiting", async () => {
    const { a, b, matchId } = await pair();
    await propose(a, matchId);
    w.advance(25 * HOUR);
    const list = await w.ok(b, "GET", `matches/${matchId}/challenges`);
    expect(list.data[0].status).toBe("expired");
    await propose(a, matchId);
    await w.ok(a, "POST", `matches/${matchId}/unmatch`);
    expect(w.challengeLog[1].status).toBe("cancelled");
  });

  it("does not offer the game flow without an active match, and rejects unknown games", async () => {
    const { a, matchId } = await pair();
    const stranger = await w.member(5);
    expect((await w.api(stranger, "POST", `matches/${matchId}/challenges`, { gameType: "quiz_arena", mode: "duel" })).status).toBe(404);
    expect((await w.api(a, "POST", `matches/${matchId}/challenges`, { gameType: "bogus", mode: "x" })).status).toBe(400);
    void StoreConflictError;
  });
});
