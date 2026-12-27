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
