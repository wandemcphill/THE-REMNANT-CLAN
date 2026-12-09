import { describe, expect, it } from "vitest";
import { liveBlastTarget } from "@/lib/communications/live-blast-target";

describe("platform LIVE blast target", () => {
  it("notifies the official host when the admin does not name one", () => {
    expect(
      liveBlastTarget({
        platformProfileId: "mumcy-profile",
      })
    ).toEqual({
      eventType: "host_live",
      contextId: "mumcy-profile",
      url: "/live",
    });
  });

  it("does not fall back to the signed-in admin", () => {
    const target = liveBlastTarget({ platformProfileId: null });
    expect("error" in target && target.error).toMatch(/not configured/i);
  });

  it("keeps an explicit affiliate or host target", () => {
    expect(liveBlastTarget({ affiliateId: "hub-1", platformProfileId: "mumcy" })).toEqual({
      eventType: "affiliate_live",
      contextId: "hub-1",
      url: "/affiliates",
    });
    expect(liveBlastTarget({ hostId: "gifter-1", platformProfileId: "mumcy" })).toEqual({
      eventType: "host_live",
      contextId: "gifter-1",
      url: "/live",
    });
  });
});
