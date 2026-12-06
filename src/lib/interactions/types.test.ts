import { describe, expect, it } from "vitest";
import {
  NON_FINANCIAL_INTERACTIONS,
  followTargetFromPageContext,
} from "@/lib/interactions/types";

describe("Phase 3 shared interactions", () => {
  it("keeps like/vote/follow/share distinct from gift", () => {
    expect(NON_FINANCIAL_INTERACTIONS).toContain("like");
    expect(NON_FINANCIAL_INTERACTIONS).toContain("vote");
    expect(NON_FINANCIAL_INTERACTIONS).toContain("follow");
    expect(NON_FINANCIAL_INTERACTIONS).toContain("share");
    expect(NON_FINANCIAL_INTERACTIONS).not.toContain("gift");
  });

  it("maps page contexts to follow targets", () => {
    expect(followTargetFromPageContext({ pageType: "affiliate", pageId: "a1" })).toEqual({
      targetType: "affiliate",
      targetId: "a1",
    });
    expect(followTargetFromPageContext({ pageType: "sponsor", pageId: "s1" })).toEqual({
      targetType: "sponsor",
      targetId: "s1",
    });
  });
});
