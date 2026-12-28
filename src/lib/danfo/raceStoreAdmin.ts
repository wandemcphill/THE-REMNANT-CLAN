import { createClient } from '@supabase/supabase-js';

/**
 * Server-only privileged Supabase client for authoritative TRC Danfo race mutations.
 * NEVER import this module into Client Components. Every route handler MUST verify
 * the caller via `supabase.auth.getUser()` before calling any mutation with this client.
 */
export function createDanfoRaceAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('Server Supabase configuration missing for authoritative race store.');
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const TRANSIENT_PATTERNS = [
  /fetch failed/i,
  /ECONNRESET/i,
  /ETIMEDOUT/i,
  /ENOTFOUND/i,
  /UND_ERR_/i,
  /network/i,
  /timeout/i,
  /502|503|504/,
];

export function isTransientSupabaseError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err ?? '');
  return TRANSIENT_PATTERNS.some((re) => re.test(msg));
}

/**
 * Bounded exponential backoff with jitter for transient Supabase PostgREST / network failures.
 * Never retries deterministic Postgres permission (42501), check-constraint, or 4xx errors.
 */
export async function withSupabaseRetry<T>(
  operation: () => Promise<T>,
  options?: { maxAttempts?: number; baseDelayMs?: number },
): Promise<T> {
  const maxAttempts = options?.maxAttempts ?? 4;
  const baseDelayMs = options?.baseDelayMs ?? 220;
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts - 1 || !isTransientSupabaseError(err)) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 140);
      const delay = baseDelayMs * Math.pow(2, attempt) + jitter;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}
