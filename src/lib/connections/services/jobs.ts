/** Durable event queue (connections_jobs). Producers only ever call enqueue(); the worker drains it. */
import { StoreConflictError } from "../store";
import type { JobKind } from "../types";
import type { Deps } from "./deps";

export type ProfileEventReason = "new_member" | "profile_updated" | "verification_changed" | "visibility_changed";

/**
 * Enqueues a job. A pending job with the same dedupe key already exists => coalesced (a burst of edits becomes one
 * evaluation). Never throws into the caller's request path: failures to enqueue are recoverable by reconciliation.
 */
export async function enqueue(
  deps: Deps, kind: JobKind, dedupeKey: string, payload: Record<string, unknown>, delayMs = 0,
): Promise<"queued" | "coalesced" | "error"> {
  try {
    await deps.store.insert("jobs", {
      kind, dedupeKey, payload, status: "pending", attempts: 0, maxAttempts: 5,
      runAfter: deps.now() + delayMs, lockedAt: null, lastError: null, finishedAt: null,
    });
    return "queued";
  } catch (e) {
    if (e instanceof StoreConflictError) return "coalesced";
    return "error";
  }
}

/** Short debounce so rapid successive edits collapse into one evaluation of the final state. */
export const PROFILE_EVENT_DELAY_MS = 5_000;

export const enqueueProfileEvent = (deps: Deps, userId: string, reason: ProfileEventReason) =>
  enqueue(deps, "profile_event", `profile:${userId}`, { userId, reason }, PROFILE_EVENT_DELAY_MS);
