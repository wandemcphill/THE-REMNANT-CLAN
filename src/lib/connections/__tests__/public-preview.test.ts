import { beforeEach, describe, expect, it } from "vitest";
import { CONNECTIONS_SAMPLE_CARDS, buildPublicConnectionsPreview } from "../services/public-preview";
import { makeWorld, type World } from "../testing/harness";

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});

describe("Connections public discovery previews", () => {
  it("returns explicitly labelled sample layouts across all 7 sections even without a DB store", async () => {
    const payload = await buildPublicConnectionsPreview(null, { enabled: true });
    expect(payload.enabled).toBe(true);
    expect(payload.livePublicEvents).toEqual([]);
    expect(payload.livePublicRequests).toEqual([]);
    expect(payload.livePublicActivities).toEqual([]);

    for (const sec of ["love", "friends", "requests", "events", "nikah", "introductions", "blueprint"] as const) {
      const cards = payload.sampleCards[sec];
      expect(cards.length).toBeGreaterThan(0);
      for (const c of cards) {
        expect(c.isSample).toBe(true);
        expect(c.sampleLabel).toBe("Sample Preview — Not a real member");
      }
    }
    expect(Object.keys(CONNECTIONS_SAMPLE_CARDS)).toHaveLength(7);
  });

  it("includes only non-adult all_eligible listings where the active host opted into publicPreview, with zero owner PII", async () => {
    const activeHost = await w.member(1, { name: "SecretOwnerName" });
    await w.ok(activeHost, "PATCH", "profile", { bio: "Private Bio" });
    const otherHost = await w.member(2, { name: "PausedHost" });

    // 1. Public-opted Event (eligible for public discovery)
    const pubEv = await w.ok(activeHost, "POST", "events", {
      category: "req_event_hangout",
      title: "Sunday Coffee & Board Games",
      description: "Meet other creatives",
      eventPlace: "Victoria Island",
      eventWhen: "weekend",
      audience: "any",
      publicPreview: true,
    });

    // 2. Private-default Event (MUST NOT appear publicly)
    await w.ok(otherHost, "POST", "events", {
      category: "req_event_party",
      title: "Members-Only Party",
      description: "Hidden from guests",
      eventPlace: "Ikoyi",
      eventWhen: "weekend",
      audience: "any",
    });

    // 3. Public-opted safe non-adult Request (eligible)
    const safeReq = await w.ok(activeHost, "POST", "requests", {
      category: "req_friendship",
      title: "Weekend Coding Study Group",
      description: "React & TypeScript practice",
      audience: "any",
      publicPreview: true,
    });
    await w.ok(activeHost, "POST", `requests/${safeReq.id}/publish`);

    // 4. Public-opted Friendship Activity (eligible)
    const pubAct = await w.ok(activeHost, "POST", "activities", {
      category: "study",
      title: "Saturday Morning Jog",
      description: "Easy 5km pace",
      maxParticipants: 8,
      publicPreview: true,
    });

    const preview = await buildPublicConnectionsPreview(w.store, { enabled: true, now: w.clock.t });
    expect(preview.livePublicEvents.map((e) => e.id)).toEqual([pubEv.id]);
    expect(preview.livePublicRequests.map((r) => r.id)).toEqual([safeReq.id]);
    expect(preview.livePublicActivities.map((a) => a.id)).toEqual([pubAct.id]);

    // Zero owner PII (displayName, userId, bio) on any public item
    const serialized = JSON.stringify([
      ...preview.livePublicEvents,
      ...preview.livePublicRequests,
      ...preview.livePublicActivities,
    ]);
    expect(serialized).not.toContain("SecretOwnerName");
    expect(serialized).not.toContain("Private Bio");
    expect(serialized).not.toContain(String(activeHost));
    expect(serialized).not.toContain("Members-Only Party");

    // Deactivating the host immediately removes their listings from public discovery
    await w.ok(activeHost, "POST", "profile/status", { mode: "deactivate" });
    const afterDeactivate = await buildPublicConnectionsPreview(w.store, { enabled: true, now: w.clock.t });
    expect(afterDeactivate.livePublicEvents).toEqual([]);
    expect(afterDeactivate.livePublicRequests).toEqual([]);
    expect(afterDeactivate.livePublicActivities).toEqual([]);
  });

  it("rejects publicPreview opt-in on adult categories or restricted audiences", async () => {
    const member = await w.member(1);
    const adultRes = await w.api(member, "POST", "requests", {
      category: "req_casual", // adultOnly: true
      title: "Casual connection",
      description: "Private adult request",
      publicPreview: true,
    });
    expect(adultRes.status).toBeGreaterThanOrEqual(400);

    const audienceReq = await w.api(member, "POST", "requests", {
      category: "req_friendship",
      title: "Women study circle",
      description: "Restricted audience",
      audience: "women",
      publicPreview: true,
    });
    expect(audienceReq.status).toBeGreaterThanOrEqual(400);

    const audienceAct = await w.api(member, "POST", "activities", {
      category: "study",
      title: "Ladies Yoga",
      description: "Restricted audience",
      audience: "women",
      publicPreview: true,
    });
    expect(audienceAct.status).toBeGreaterThanOrEqual(400);
  });

  it("blocks suspended or deactivated accounts from publishing previously drafted requests", async () => {
    const member = await w.member(1);
    const draft = await w.ok(member, "POST", "requests", {
      category: "req_friendship",
      title: "Saved Draft",
      description: "Will deactivate before publishing",
    });

    await w.ok(member, "POST", "profile/status", { mode: "deactivate" });
    const res = await w.api(member, "POST", `requests/${draft.id}/publish`, {});
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
