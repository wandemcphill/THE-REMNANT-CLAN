import { describe, expect, it } from "vitest";
import { MEMBER_CAMPAIGN_PATH, notificationHref } from "@/lib/notifications/href";

describe("notificationHref", () => {
  it("opens a campaign alert on the member campaign screen", () => {
    expect(notificationHref({ context_type: "campaign", payload: {} })).toBe(
      MEMBER_CAMPAIGN_PATH
    );
    expect(
      notificationHref({ context_type: "campaign", payload: { url: "/campaigns" } })
    ).toBe("/wallet/campaigns");
    expect(
      notificationHref({
        context_type: "campaign",
        payload: { url: "/wallet/campaigns" },
      })
    ).toBe("/wallet/campaigns");
  });

  it("keeps an explicit route and the other context fallbacks", () => {
    expect(notificationHref({ context_type: "raffle_draw", payload: { url: "/raffle" } })).toBe(
      "/raffle"
    );
    expect(notificationHref({ context_type: "box_event", payload: {} })).toBe("/battles");
    expect(notificationHref({ context_type: "host", payload: {} })).toBe("/live");
    expect(notificationHref({ context_type: null, payload: {} })).toBeNull();
  });
});
