import { describe, expect, it } from "vitest";
import {
  buildAiCacheKey,
  DEFAULT_AI_QUOTA_CONFIG,
  evaluateAiPolicy,
} from "@/lib/ai/guardrails";

const ENABLED_QUOTA = {
  ...DEFAULT_AI_QUOTA_CONFIG,
  enabled: true,
};

describe("ai/guardrails", () => {
  it("fails closed when disabled and rejects forbidden actions (chatbots, flyer generation, live assist, auto-bans, finance edits)", () => {
    expect(
      evaluateAiPolicy({
        task: "post_match_explanation",
        actorRole: "member",
        matchStatus: "completed",
        userDailyUsed: 0,
        globalDailyUsed: 0,
        windowUsed: 0,
      })
    ).toMatchObject({ allowed: false, reason: "ai_disabled" });

    for (const forbidden of [
      "live_match_assist",
      "change_match_result",
      "automatic_ban",
      "alter_financial_record",
      "publish_unapproved_question",
      "unrestricted_chatbot",
      "flyer_generation",
    ]) {
      expect(
        evaluateAiPolicy({
          task: forbidden,
          actorRole: "mumcy_imisi",
          matchStatus: "completed",
          userDailyUsed: 0,
          globalDailyUsed: 0,
          windowUsed: 0,
          quota: ENABLED_QUOTA,
        })
      ).toMatchObject({ allowed: false, reason: "forbidden_capability" });
    }
  });

  it("blocks explanations during live matches, restricts editorial AI to staff, and enforces hard quotas", () => {
    expect(
      evaluateAiPolicy({
        task: "post_match_explanation",
        actorRole: "member",
        matchStatus: "live",
        userDailyUsed: 0,
        globalDailyUsed: 0,
        windowUsed: 0,
        quota: ENABLED_QUOTA,
      })
    ).toMatchObject({ allowed: false, reason: "live_match_blocked" });

    expect(
      evaluateAiPolicy({
        task: "question_draft",
        actorRole: "member",
        userDailyUsed: 0,
        globalDailyUsed: 0,
        windowUsed: 0,
        quota: ENABLED_QUOTA,
      })
    ).toMatchObject({ allowed: false, reason: "role_not_permitted" });

    expect(
      evaluateAiPolicy({
        task: "question_draft",
        actorRole: "chief_moderator",
        userDailyUsed: ENABLED_QUOTA.maxRequestsPerUserPerDay,
        globalDailyUsed: 100,
        windowUsed: 0,
        quota: ENABLED_QUOTA,
      })
    ).toMatchObject({ allowed: false, reason: "user_daily_quota_exceeded" });

    expect(
      evaluateAiPolicy({
        task: "post_match_explanation",
        actorRole: "member",
        matchStatus: "completed",
        userDailyUsed: 1,
        globalDailyUsed: 10,
        windowUsed: 1,
        quota: ENABLED_QUOTA,
      })
    ).toEqual({ allowed: true, cacheScope: "post_match_explanation:member" });

    expect(buildAiCacheKey("question_draft", "nigeria-history-1960")).toMatch(
      /^trc:ai:question_draft:[0-9a-f]{24}$/
    );
  });
});
