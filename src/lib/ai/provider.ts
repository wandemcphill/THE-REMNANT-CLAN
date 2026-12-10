/**
 * TRC Bounded Server-Side AI Gateway & Pluggable Provider Adapter (Section 6.H).
 *
 * Enforces:
 * - Strict `evaluateAiPolicy` gating BEFORE hitting any external provider.
 * - Per-user daily, global daily, and sliding window quotas.
 * - Deterministic response caching (`buildAiCacheKey`).
 * - `enforcedOutputReviewStatus: "draft"` on question drafting tasks (never auto-published).
 * - Graceful deterministic fallback whenever AI is disabled, rate-limited, live-blocked, or offline.
 */

import {
  buildAiCacheKey,
  DEFAULT_AI_QUOTA_CONFIG,
  evaluateAiPolicy,
  type AiCompletionResponse,
  type AiPolicyDecision,
  type AiProviderAdapter,
  type AiQuotaConfig,
  type AllowedAiTask,
} from "./guardrails";
import type { ClanRole } from "@/types/database";

export interface AiGatewayRequest {
  userId: string;
  actorRole: ClanRole | "anon";
  task: string;
  prompt: string;
  canonicalInput: string;
  matchStatus?: "scheduled" | "live" | "completed" | "cancelled";
  nowMs: number;
}

export type AiGatewayResult =
  | {
      ok: true;
      fallbackUsed: false;
      response: AiCompletionResponse;
    }
  | {
      ok: false;
      fallbackUsed: true;
      reason: Exclude<AiPolicyDecision, { allowed: true }>["reason"] | "provider_unavailable";
      fallbackMessage: string;
    };

export interface AiUsageCounters {
  getDayKey(nowMs: number): string;
  getUserDailyUsed(userId: string, dayKey: string): number;
  getGlobalDailyUsed(dayKey: string): number;
  getWindowUsed(userId: string, nowMs: number, windowMs: number): number;
  recordUsage(entry: { userId: string; dayKey: string; nowMs: number }): void;
}

export class InMemoryAiUsageTracker implements AiUsageCounters {
  private readonly userDaily = new Map<string, number>();
  private readonly globalDaily = new Map<string, number>();
  private readonly windowHits = new Map<string, number[]>();

  getDayKey(nowMs: number): string {
    return new Date(nowMs).toISOString().slice(0, 10);
  }

  getUserDailyUsed(userId: string, dayKey: string): number {
    return this.userDaily.get(`${dayKey}:${userId}`) ?? 0;
  }

  getGlobalDailyUsed(dayKey: string): number {
    return this.globalDaily.get(dayKey) ?? 0;
  }

  getWindowUsed(userId: string, nowMs: number, windowMs: number): number {
    const hits = (this.windowHits.get(userId) ?? []).filter((t) => nowMs - t < windowMs);
    this.windowHits.set(userId, hits);
    return hits.length;
  }

  recordUsage(entry: { userId: string; dayKey: string; nowMs: number }): void {
    const uKey = `${entry.dayKey}:${entry.userId}`;
    this.userDaily.set(uKey, (this.userDaily.get(uKey) ?? 0) + 1);
    this.globalDaily.set(entry.dayKey, (this.globalDaily.get(entry.dayKey) ?? 0) + 1);
    const hits = this.windowHits.get(entry.userId) ?? [];
    hits.push(entry.nowMs);
    this.windowHits.set(entry.userId, hits);
  }
}

/** OpenAI-compatible HTTP provider adapter using standard server `fetch` (zero proxy servers). */
export class HttpAiProviderAdapter implements AiProviderAdapter {
  readonly providerName: string;

  constructor(
    private readonly opts: {
      providerName: string;
      endpointUrl: string;
      apiKey: string;
      model: string;
      fetchImpl?: typeof fetch;
    }
  ) {
    this.providerName = opts.providerName;
  }

  async complete(req: {
    task: AllowedAiTask;
    prompt: string;
    maxTokens: number;
    cacheKey: string;
  }): Promise<AiCompletionResponse> {
    const doFetch = this.opts.fetchImpl ?? fetch;
    const res = await doFetch(this.opts.endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.opts.apiKey}`,
      },
      body: JSON.stringify({
        model: this.opts.model,
        max_tokens: req.maxTokens,
        messages: [
          {
            role: "system",
            content:
              "You are a bounded TRC editorial & educational helper. Never answer live quiz matches or alter scores.",
          },
          { role: "user", content: req.prompt },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`AI provider returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { total_tokens?: number };
    };
    const text = json.choices?.[0]?.message?.content?.trim() || "";
    if (!text) {
      throw new Error("Empty completion response");
    }
    return {
      provider: this.providerName,
      model: this.opts.model,
      text,
      usageTokens: json.usage?.total_tokens ?? 0,
      cached: false,
      ...(req.task === "question_draft"
        ? { enforcedOutputReviewStatus: "draft" as const }
        : {}),
    };
  }
}

export class AiGatewayService {
  private readonly cache = new Map<string, AiCompletionResponse>();

  constructor(
    private readonly adapter: AiProviderAdapter,
    private readonly quota: AiQuotaConfig = DEFAULT_AI_QUOTA_CONFIG,
    private readonly usage: AiUsageCounters = new InMemoryAiUsageTracker()
  ) {}

  async execute(req: AiGatewayRequest): Promise<AiGatewayResult> {
    const dayKey = this.usage.getDayKey(req.nowMs);
    const decision = evaluateAiPolicy({
      task: req.task,
      actorRole: req.actorRole,
      matchStatus: req.matchStatus,
      userDailyUsed: this.usage.getUserDailyUsed(req.userId, dayKey),
      globalDailyUsed: this.usage.getGlobalDailyUsed(dayKey),
      windowUsed: this.usage.getWindowUsed(req.userId, req.nowMs, this.quota.rateLimitWindowMs),
      quota: this.quota,
    });

    if (!decision.allowed) {
      return {
        ok: false,
        fallbackUsed: true,
        reason: decision.reason,
        fallbackMessage: decision.fallbackMessage,
      };
    }

    const task = req.task as AllowedAiTask;
    const cacheKey = buildAiCacheKey(task, req.canonicalInput);
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        fallbackUsed: false,
        response: {
          ...cached,
          cached: true,
          ...(task === "question_draft"
            ? { enforcedOutputReviewStatus: "draft" as const }
            : {}),
        },
      };
    }

    try {
      this.usage.recordUsage({ userId: req.userId, dayKey, nowMs: req.nowMs });
      const raw = await this.adapter.complete({
        task,
        prompt: req.prompt,
        maxTokens: this.quota.maxTokensPerRequest,
        cacheKey,
      });
      const safeResponse: AiCompletionResponse = {
        ...raw,
        cached: false,
        ...(task === "question_draft"
          ? { enforcedOutputReviewStatus: "draft" as const }
          : {}),
      };
      this.cache.set(cacheKey, safeResponse);
      return { ok: true, fallbackUsed: false, response: safeResponse };
    } catch {
      return {
        ok: false,
        fallbackUsed: true,
        reason: "provider_unavailable",
        fallbackMessage: "AI assistant temporarily unavailable; deterministic fallback active.",
      };
    }
  }
}
