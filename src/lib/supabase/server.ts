import { cache } from "react";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Server Component render context — middleware/proxy refreshes session cookies
          }
        },
      },
    }
  );
}

/**
 * Per-request memoized authenticated user lookup for React Server Components
 * (prevents duplicate GoTrue `auth.getUser()` network roundtrips across RootLayout + Page).
 */
export const getServerAuthUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});


/**
 * Read the verified subject from the access-token claims.
 * Unlike getUser(), this avoids a round trip to the Auth service when the
 * project uses asymmetric JWT signing keys (the recommended configuration).
 */
export const getServerAuthUserId = cache(async (): Promise<string | null> => {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data) return null;
    const subject = data.claims?.sub;
    return typeof subject === "string" && subject.length > 0 ? subject : null;
  } catch {
    return null;
  }
});
