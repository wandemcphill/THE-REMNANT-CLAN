import { describe, expect, it } from "vitest";
import type { AiProviderAdapter } from "./guardrails";
import { AiGatewayService, HttpAiProviderAdapter, InMemoryAiUsageTracker } from "./provider";

describe("Bounded AiGatewayService", () => {
  const mockAdapter: AiProviderAdapter = {
    providerName: "mock-gemini",
    async complete(req) {
      return {
        provider: "mock-gemini",
        model: "gemini-2.5-flash",
        text: `Response for ${req.task}`,
        usageTokens: 42,
        cached: false,
      };
    },
  };

  it("enforces live-match block, caches hits, enforces draft-only on question_draft, and enforces quotas", async () => {
    const gateway = new AiGatewayService(
      mockAdapter,
      {
        enabled: true,
        maxRequestsPerUserPerDay: 2,
        maxGlobalRequestsPerDay: 10,
        maxTokensPerRequest: 500,
        rateLimitWindowMs: 60_000,
        maxRequestsPerWindow: 2,
      },
      new InMemoryAiUsageTracker()
    );

    // Blocked during live competitive match
    const liveBlocked = await gateway.execute({
      userId: "u1",
      actorRole: "member",
      task: "post_match_explanation",
      prompt: "Explain Q1",
      canonicalInput: "m1:q1",
      matchStatus: "live",
      nowMs: 1_000,
    });
    expect(liveBlocked).toMatchObject({ ok: false, fallbackUsed: true, reason: "live_match_blocked" });

    // Staff drafting question succeeds and stamps draft-only
    const draft1 = await gateway.execute({
      userId: "staff-1",
      actorRole: "chief_moderator",
      task: "question_draft",
      prompt: "Draft Naija music Q",
      canonicalInput: "naija:music:1",
      nowMs: 2_000,
    });
    expect(draft1).toMatchObject({
      ok: true,
      response: { cached: false, enforcedOutputReviewStatus: "draft" },
    });

    // Repeat identical canonical input hits cache cleanly without burning provider call
    const draftCached = await gateway.execute({
      userId: "staff-1",
      actorRole: "chief_moderator",
      task: "question_draft",
      prompt: "Draft Naija music Q",
      canonicalInput: "naija:music:1",
      nowMs: 3_000,
    });
    expect(draftCached).toMatchObject({
      ok: true,
      response: { cached: true, enforcedOutputReviewStatus: "draft" },
    });

    // Hit rate limit / daily quota cleanly on uncached calls
    await gateway.execute({
      userId: "staff-1",
      actorRole: "chief_moderator",
      task: "question_draft",
      prompt: "Draft Q2",
      canonicalInput: "naija:music:2",
      nowMs: 4_000,
    });
    const limited = await gateway.execute({
      userId: "staff-1",
      actorRole: "chief_moderator",
      task: "question_draft",
      prompt: "Draft Q3",
      canonicalInput: "naija:music:3",
      nowMs: 5_000,
    });
    expect(limited.ok).toBe(false);
    expect(limited).toMatchObject({ fallbackUsed: true });
  });

  it("falls back gracefully when HttpAiProviderAdapter encounters network failure", async () => {
    const adapter = new HttpAiProviderAdapter({
      providerName: "test-http",
      endpointUrl: "https://ai.example.invalid/v1/chat",
      apiKey: "secret",
      model: "model-x",
      fetchImpl: async () => new Response("error", { status: 503 }),
    });
    const gateway = new AiGatewayService(adapter, {
      enabled: true,
      maxRequestsPerUserPerDay: 5,
      maxGlobalRequestsPerDay: 10,
      maxTokensPerRequest: 500,
      rateLimitWindowMs: 60_000,
      maxRequestsPerWindow: 5,
    });

    const res = await gateway.execute({
      userId: "u2",
      actorRole: "member",
      task: "post_match_explanation",
      prompt: "Explain",
      canonicalInput: "m2:q1",
      matchStatus: "completed",
      nowMs: 1_000,
    });
    expect(res).toMatchObject({
      ok: false,
      fallbackUsed: true,
      reason: "provider_unavailable",
    });
  });
});
