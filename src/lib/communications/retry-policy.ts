/**
 * Mirrors `trc_comm_mark_result` / `trc_comm_retry_transient` without touching the DB.
 * attempt_count in SQL is the count *before* the current failure write; backoff uses that value.
 */

/** Failures requeue while attempts stay under this threshold (SQL: attempt_count < 4). */
export const COMM_TRANSIENT_ATTEMPT_LIMIT = 4;

export function transientFailureWillRequeue(input: {
  attemptCount: number;
  permanent?: boolean | null;
  alreadyPermanent?: boolean | null;
}): boolean {
  if (input.permanent) return false;
  if (input.alreadyPermanent) return false;
  return Number(input.attemptCount) < COMM_TRANSIENT_ATTEMPT_LIMIT;
}

/** Minutes until next claim: 1m * 2^attempt_count (matches SQL power(2, attempt_count)). */
export function retryBackoffMinutes(attemptCount: number): number {
  const n = Math.max(0, Math.floor(Number(attemptCount) || 0));
  return 2 ** n;
}

/**
 * Admin "Retry transient failures" only pulls deferred pending rows that are not
 * quiet-hour deferrals and not permanently failed.
 */
export function retryTransientEligible(row: {
  status: string;
  permanentFailure?: boolean | null;
  nextAttemptAt?: string | Date | null;
  lastError?: string | null;
  now?: Date;
}): boolean {
  if (row.status !== "pending") return false;
  if (row.permanentFailure) return false;
  if (row.nextAttemptAt == null) return false;
  const next = row.nextAttemptAt instanceof Date ? row.nextAttemptAt : new Date(row.nextAttemptAt);
  if (Number.isNaN(next.getTime())) return false;
  const now = row.now ?? new Date();
  if (!(next.getTime() > now.getTime())) return false;
  return row.lastError !== "deferred for quiet hours";
}

/** Hub labels: terminal failed/suppressed vs queue that may still include backoff retries. */
export function failureVisibilityNote(counts: Record<string, number> | undefined | null): string {
  const c = counts || {};
  const failed = Number(c.failed || 0);
  const suppressed = Number(c.suppressed || 0);
  const pending = Number(c.pending || 0);
  const parts: string[] = [];
  if (failed + suppressed > 0) {
    parts.push(
      `${failed + suppressed} terminal (failed ${failed}, suppressed ${suppressed}) — not auto-retried`
    );
  } else {
    parts.push("No terminal failed or suppressed rows in this filter");
  }
  if (pending > 0) {
    parts.push(
      `${pending} pending may include never-sent rows and transient failures waiting on backoff; use Retry transient failures to pull deferred non-quiet rows forward`
    );
  }
  return parts.join(". ") + ".";
}
