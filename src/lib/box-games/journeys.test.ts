import { describe, expect, it } from "vitest";
import {
  BOX_GAMES_PRODUCT,
  boxCrownSuccessMessage,
  boxEntrySuccessMessage,
  canManageBoxGameEvent,
  evaluateBoxCrownWinner,
  evaluateBoxEntrySubmission,
  evaluateBoxOpenVoting,
  evaluateBoxVote,
  formatBoxWinnerName,
  isBoxEntryOpen,
  isBoxVotingOpen,
} from "@/lib/box-games/journeys";
import { PRODUCT_TERMS } from "@/lib/product-terminology";
import type { ClanRole } from "@/types/database";

/**
 * FP-BOX journey harness — entry, denial, result.
 * Pure Vitest contracts (no live DB). Box Games / affiliates only — not Arena.
 */
describe("FP-BOX product boundary", () => {
  it("labels the surface as box games hosted by affiliates — not Arena", () => {
    expect(BOX_GAMES_PRODUCT.label).toBe(PRODUCT_TERMS.boxGames);
    expect(BOX_GAMES_PRODUCT.affiliateTerm).toBe(PRODUCT_TERMS.affiliates);
    expect(BOX_GAMES_PRODUCT.notArena).toBe(true);
    expect(BOX_GAMES_PRODUCT.hostKinds).toEqual([
      "main",
      "affiliate",
      "gifter",
      "sponsor",
    ]);
    expect(BOX_GAMES_PRODUCT.label).not.toMatch(/arena/i);
    expect(BOX_GAMES_PRODUCT.label).not.toMatch(/buzz/i);
  });
});

describe("FP-BOX entry journey", () => {
  const base = {
    authenticated: true,
    eventFound: true,
    eventStatus: "open" as const,
    introMode: "photo_text" as const,
    introText: "Representing Lagos State tonight",
    introPhotoUrl: "https://cdn.example/portrait.jpg",
  };

  it("accepts a photo_text entry while the Box Game is open", () => {
    const result = evaluateBoxEntrySubmission(base);
    expect(result).toEqual({ ok: true, outcome: "entered" });
    expect(isBoxEntryOpen("open")).toBe(true);
    expect(isBoxEntryOpen("live")).toBe(true);
    expect(boxEntrySuccessMessage()).toMatch(/Box Game/i);
  });

  it("allows a pending contestant to refresh their entry", () => {
    expect(
      evaluateBoxEntrySubmission({
        ...base,
        existingApplicationStatus: "pending",
      })
    ).toEqual({ ok: true, outcome: "updated_pending" });
  });

  it("accepts a verified video intro within 30–60 seconds", () => {
    expect(
      evaluateBoxEntrySubmission({
        authenticated: true,
        eventFound: true,
        eventStatus: "live",
        introMode: "video",
        introVideoUrl: "https://cdn.example/intro.mp4",
        introVideoDurationSeconds: 45,
        mediaVerificationId: "ver-box-1",
      })
    ).toEqual({ ok: true, outcome: "entered" });
  });
});

describe("FP-BOX entry denials", () => {
  it("denies unauthenticated and missing-event submissions", () => {
    expect(
      evaluateBoxEntrySubmission({
        authenticated: false,
        eventFound: true,
        eventStatus: "open",
        introMode: "photo_text",
        introText: "hi",
      }).ok
    ).toBe(false);
    expect(
      evaluateBoxEntrySubmission({
        authenticated: true,
        eventFound: false,
        eventStatus: "open",
        introMode: "photo_text",
        introText: "hi",
      })
    ).toEqual({ ok: false, error: "event not found" });
  });

  it("denies entry once voting has started or the Box Game completed", () => {
    expect(isBoxEntryOpen("voting")).toBe(false);
    expect(isBoxEntryOpen("completed")).toBe(false);
    expect(
      evaluateBoxEntrySubmission({
        authenticated: true,
        eventFound: true,
        eventStatus: "voting",
        introMode: "photo_text",
        introText: "late entry",
      })
    ).toEqual({ ok: false, error: "entries are closed" });
  });

  it("denies video intros without server verification or duration", () => {
    expect(
      evaluateBoxEntrySubmission({
        authenticated: true,
        eventFound: true,
        eventStatus: "open",
        introMode: "video",
        introVideoUrl: "https://cdn.example/clip.mp4",
        introVideoDurationSeconds: 40,
      })
    ).toEqual({
      ok: false,
      error: "media verification required for video introduction",
    });
    expect(
      evaluateBoxEntrySubmission({
        authenticated: true,
        eventFound: true,
        eventStatus: "open",
        introMode: "video",
        introVideoUrl: "https://cdn.example/clip.mp4",
        introVideoDurationSeconds: 20,
        mediaVerificationId: "ver-short",
      }).ok
    ).toBe(false);
  });

  it("denies edits after the contestant leaves pending", () => {
    expect(
      evaluateBoxEntrySubmission({
        authenticated: true,
        eventFound: true,
        eventStatus: "open",
        introMode: "photo_text",
        introText: "rewrite",
        existingApplicationStatus: "approved",
      })
    ).toEqual({
      ok: false,
      error: "entry not updatable (not pending) or conflict",
    });
  });
});

describe("FP-BOX vote denials and idempotency", () => {
  const now = new Date("2026-12-11T12:00:00+01:00");

  it("records a first vote on an eligible contestant", () => {
    expect(
      evaluateBoxVote({
        authenticated: true,
        eventFound: true,
        eventStatus: "voting",
        applicationFound: true,
        applicationStatus: "approved",
        targetApplicationId: "app-a",
        now,
      })
    ).toEqual({ ok: true, outcome: "voted" });
  });

  it("replays the same vote as idempotent and blocks a second contestant", () => {
    expect(
      evaluateBoxVote({
        authenticated: true,
        eventFound: true,
        eventStatus: "voting",
        applicationFound: true,
        applicationStatus: "finalist",
        priorVoteApplicationId: "app-a",
        targetApplicationId: "app-a",
        now,
      })
    ).toEqual({ ok: true, outcome: "idempotent" });

    expect(
      evaluateBoxVote({
        authenticated: true,
        eventFound: true,
        eventStatus: "voting",
        applicationFound: true,
        applicationStatus: "approved",
        priorVoteApplicationId: "app-a",
        targetApplicationId: "app-b",
        now,
      })
    ).toEqual({ ok: false, error: "already voted in this Box Game" });
  });

  it("denies votes when the Box Game is completed, closed by clock, or contestant pending", () => {
    expect(isBoxVotingOpen("completed")).toBe(false);
    expect(
      evaluateBoxVote({
        authenticated: true,
        eventFound: true,
        eventStatus: "completed",
        applicationFound: true,
        applicationStatus: "approved",
        targetApplicationId: "app-a",
        now,
      })
    ).toEqual({ ok: false, error: "voting is closed for this event" });

    expect(
      evaluateBoxVote({
        authenticated: true,
        eventFound: true,
        eventStatus: "voting",
        votingClosesAt: "2026-12-11T10:00:00+01:00",
        applicationFound: true,
        applicationStatus: "approved",
        targetApplicationId: "app-a",
        now,
      })
    ).toEqual({ ok: false, error: "voting is closed for this event" });

    expect(
      evaluateBoxVote({
        authenticated: true,
        eventFound: true,
        eventStatus: "live",
        applicationFound: true,
        applicationStatus: "pending",
        targetApplicationId: "app-a",
        now,
      })
    ).toEqual({ ok: false, error: "contestant is not eligible for votes" });
  });
});

describe("FP-BOX management denials (open voting)", () => {
  it("lets clan admins and affiliate staff open voting; blocks ordinary moderators on main", () => {
    expect(
      canManageBoxGameEvent({ role: "mumcy_imisi", hostPageType: "main" })
    ).toBe(true);
    expect(
      canManageBoxGameEvent({ role: "chief_moderator", hostPageType: "main" })
    ).toBe(true);
    expect(
      canManageBoxGameEvent({ role: "moderator", hostPageType: "main" })
    ).toBe(false);
    expect(
      canManageBoxGameEvent({
        role: "member",
        hostPageType: "affiliate",
        isAffiliateStaff: true,
      })
    ).toBe(true);
    expect(
      canManageBoxGameEvent({
        role: "member",
        hostPageType: "affiliate",
        isAffiliateStaff: false,
      })
    ).toBe(false);
  });

  it("denies reopen on a completed Box Game and unauthorised open-voting", () => {
    expect(
      evaluateBoxOpenVoting({
        authenticated: true,
        eventFound: true,
        eventStatus: "live",
        canManage: false,
      })
    ).toEqual({
      ok: false,
      error: "not authorised to open voting for this Box Game",
    });
    expect(
      evaluateBoxOpenVoting({
        authenticated: true,
        eventFound: true,
        eventStatus: "completed",
        canManage: true,
      })
    ).toEqual({
      ok: false,
      error: "completed Box Game cannot reopen voting",
    });
    expect(
      evaluateBoxOpenVoting({
        authenticated: true,
        eventFound: true,
        eventStatus: "live",
        canManage: true,
      })
    ).toEqual({ ok: true, outcome: "voting" });
  });
});

describe("FP-BOX result journey (crown winner)", () => {
  it("crowns with affiliate/group naming and marks the Box Game completed", () => {
    const crowned = evaluateBoxCrownWinner({
      authenticated: true,
      applicationFound: true,
      canManage: true,
      tiktokHandle: "@qa_member_lagos",
      representingGroup: "Lagos",
    });
    expect(crowned).toEqual({
      ok: true,
      outcome: "crowned",
      winnerName: "@qa_member_lagos (Lagos)",
      eventStatus: "completed",
    });
    expect(
      formatBoxWinnerName({
        tiktokHandle: "@solo",
        representingGroup: "  ",
      })
    ).toBe("@solo");
    expect(
      boxCrownSuccessMessage({
        tiktokHandle: "@qa_member_lagos",
        eventTitle: "State Box Clash",
      })
    ).toBe("@qa_member_lagos is the champion of State Box Clash.");
  });

  it("denies crown for ordinary members and missing entries", () => {
    expect(
      evaluateBoxCrownWinner({
        authenticated: true,
        applicationFound: true,
        canManage: false,
        tiktokHandle: "@x",
      })
    ).toEqual({
      ok: false,
      error: "not authorised to crown a winner for this Box Game",
    });
    expect(
      evaluateBoxCrownWinner({
        authenticated: true,
        applicationFound: false,
        canManage: true,
        tiktokHandle: "@x",
      })
    ).toEqual({ ok: false, error: "contestant entry not found" });
  });

  it("never grants Box Game management to every ClanRole by default on main", () => {
    const roles: ClanRole[] = [
      "member",
      "moderator",
      "gifter",
      "partner",
      "affiliate",
    ];
    for (const role of roles) {
      expect(canManageBoxGameEvent({ role, hostPageType: "main" })).toBe(false);
    }
  });
});
