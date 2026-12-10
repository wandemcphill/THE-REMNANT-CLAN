/**
 * TRC Bounded AI Architecture Contract & Policy Guardrails (Section 6.H).
 *
 * Non-negotiable constraints:
 * - AI NEVER assists contestants during live competitive matches.
 * - AI NEVER independently changes results, issues bans, alters financial records,
 *   or publishes unapproved competitive questions.
 * - No unrestricted public chatbot and no flyer-generation functionality.
 * - Server-side credentials only, provider-abstracted, strict role + quota + fallback limits.
 */

import { createHash } from "node:crypto";
import type { ClanRole } from "@/types/database";

export type AllowedAiTask =
  | "post_match_explanation"
  | "question_draft"
  | "question_duplicate_check"
  | "fact_source_check"
  | "event_copy_draft"
  | "moderation_assist";

export type ForbiddenAiAction =
  | "live_match_assist"
  | "change_match_result"
  | "automatic_ban"
  | "alter_financial_record"
  | "publish_unapproved_question"
  | "unrestricted_chatbot"
  | "flyer_generation";

export const FORBIDDEN_AI_ACTIONS: ReadonlySet<string> = new Set<ForbiddenAiAction>([
  "live_match_assist",
  "change_match_result",
  "automatic_ban",
  "alter_financial_record",
  "publish_unapproved_question",
  "unrestricted_chatbot",
  "flyer_generation",
]);

export interface AiQuotaConfig {
  enabled: boolean;
  maxRequestsPerUserPerDay: number;
  maxGlobalRequestsPerDay: number;
  maxTokensPerRequest: number;
  rateLimitWindowMs: number;
  maxRequestsPerWindow: number;
}

export const DEFAULT_AI_QUOTA_CONFIG: AiQuotaConfig = {
  enabled: false, // Fail closed until server credentials + quotas are configured
  maxRequestsPerUserPerDay: 20,
  maxGlobalRequestsPerDay: 2_000,
  maxTokensPerRequest: 1_000,
  rateLimitWindowMs: 60_000,
  maxRequestsPerWindow: 5,
};

const STAFF_ONLY_TASKS = new Set<AllowedAiTask>([
  "question_draft",
  "question_duplicate_check",
  "fact_source_check",
  "event_copy_draft",
  "moderation_assist",
]);

const STAFF_ROLES = new Set<ClanRole>([
  "mumcy_imisi",
  "chief_moderator",
  "moderator",
]);

export interface AiPolicyCheckInput {
  task: string;
  actorRole: ClanRole | "anon";
  matchStatus?: "scheduled" | "live" | "completed" | "cancelled";
  userDailyUsed: number;
  globalDailyUsed: number;
  windowUsed: number;
  quota?: AiQuotaConfig;
}

export type AiPolicyDecision =
  | { allowed: true; cacheScope: string }
  | {
      allowed: false;
      reason:
        | "forbidden_capability"
        | "ai_disabled"
        | "live_match_blocked"
        | "role_not_permitted"
        | "user_daily_quota_exceeded"
        | "global_daily_quota_exceeded"
        | "rate_limit_exceeded";
      fallbackMessage: string;
    };

/** Evaluate every bounded AI request against hard safety, role, live-match, and quota gates. */
export function evaluateAiPolicy(input: AiPolicyCheckInput): AiPolicyDecision {
  const quota = input.quota ?? DEFAULT_AI_QUOTA_CONFIG;

  if (
    FORBIDDEN_AI_ACTIONS.has(input.task) ||
    !(
      [
        "post_match_explanation",
        "question_draft",
        "question_duplicate_check",
        "fact_source_check",
        "event_copy_draft",
        "moderation_assist",
      ] as readonly string[]
    ).includes(input.task)
  ) {
    return {
      allowed: false,
      reason: "forbidden_capability",
      fallbackMessage: "Requested AI capability is outside TRC's bounded policy.",
    };
  }

  const task = input.task as AllowedAiTask;

  if (!quota.enabled) {
    return {
      allowed: false,
      reason: "ai_disabled",
      fallbackMessage: "AI assistance is currently disabled; using deterministic fallback.",
    };
  }

  if (input.actorRole === "anon") {
    return {
      allowed: false,
      reason: "role_not_permitted",
      fallbackMessage: "Authentication required for AI-assisted tools.",
    };
  }

  // Hard anti-cheating rule: never serve player explanations or assistance while match is live
  if (task === "post_match_explanation" && input.matchStatus !== "completed") {
    return {
      allowed: false,
      reason: "live_match_blocked",
      fallbackMessage: "Post-match explanations unlock only after the match is completed.",
    };
  }

  if (STAFF_ONLY_TASKS.has(task) && !STAFF_ROLES.has(input.actorRole)) {
    return {
      allowed: false,
      reason: "role_not_permitted",
      fallbackMessage: "Only authorised TRC staff can invoke editorial or moderation AI.",
    };
  }

  if (input.windowUsed >= quota.maxRequestsPerWindow) {
    return {
      allowed: false,
      reason: "rate_limit_exceeded",
      fallbackMessage: "Too many AI requests; retry shortly.",
    };
  }

  if (input.userDailyUsed >= quota.maxRequestsPerUserPerDay) {
    return {
      allowed: false,
      reason: "user_daily_quota_exceeded",
      fallbackMessage: "Daily AI usage limit reached.",
    };
  }

  if (input.globalDailyUsed >= quota.maxGlobalRequestsPerDay) {
    return {
      allowed: false,
      reason: "global_daily_quota_exceeded",
      fallbackMessage: "Platform daily AI budget exhausted; deterministic fallback active.",
    };
  }

  return { allowed: true, cacheScope: `${task}:${input.actorRole}` };
}

export function buildAiCacheKey(task: AllowedAiTask, canonicalInput: string): string {
  return `trc:ai:${task}:${createHash("sha256").update(canonicalInput).digest("hex").slice(0, 24)}`;
}

export interface AiCompletionRequest {
  task: AllowedAiTask;
  prompt: string;
  maxTokens: number;
  cacheKey: string;
}

export interface AiCompletionResponse {
  provider: string;
  model: string;
  text: string;
  usageTokens: number;
  cached: boolean;
  /** Drafted questions ALWAYS default to `reviewStatus: "draft"` — never auto-approved. */
  enforcedOutputReviewStatus?: "draft";
}

/** Provider-agnostic server-side adapter contract (supports OpenAI/Gemini/Anthropic/LiteLLM HTTP). */
export interface AiProviderAdapter {
  readonly providerName: string;
  complete(req: AiCompletionRequest): Promise<AiCompletionResponse>;
}
