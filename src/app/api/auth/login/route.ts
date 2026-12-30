import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import {
  escapePostgresLikePattern,
  resolveAuthIdentifier,
} from "@/lib/auth/auth-credentials";
import { usernameToInternalAuthEmail } from "@/lib/clan-config";
import { createClient as createServerClient } from "@/lib/supabase/server";

function jsonError(status: number, code: string) {
  return NextResponse.json(
    { ok: false, code },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

export async function POST(request: NextRequest) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 4096) return jsonError(413, "REQUEST_TOO_LARGE");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_REQUEST");
  }

  if (!body || typeof body !== "object") return jsonError(400, "INVALID_REQUEST");

  const values = body as { identifier?: unknown; password?: unknown };
  if (
    typeof values.identifier !== "string" ||
    values.identifier.length > 254 ||
    typeof values.password !== "string"
  ) {
    return jsonError(400, "INVALID_CREDENTIALS");
  }
  if (!values.password || values.password.length > 1024) {
    return jsonError(400, "INVALID_CREDENTIALS");
  }

  const resolved = resolveAuthIdentifier(values.identifier);
  if (!resolved.ok) return jsonError(400, "INVALID_IDENTIFIER");

  let authEmail = resolved.value;

  if (resolved.kind === "username") {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonError(503, "USERNAME_LOOKUP_UNAVAILABLE");
    }

    try {
      // Resolve the Auth email only on the server. Never return it to the browser:
      // a TRC username must not reveal the member's private email address.
      const admin = createSupabaseClient(supabaseUrl, serviceRoleKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      });
      const { data: profile, error: profileError } = await admin
        .from("profiles")
        .select("id")
        .ilike("username", escapePostgresLikePattern(resolved.value))
        .maybeSingle();

      if (profileError) return jsonError(503, "AUTH_UNAVAILABLE");

      // Use a plausible internal address for unknown usernames as well. This
      // ensures both known and unknown usernames take the same Auth password
      // verification path, avoiding a direct username-existence oracle.
      authEmail = usernameToInternalAuthEmail(resolved.value);

      if (profile) {
        const { data: authResult, error: userError } =
          await admin.auth.admin.getUserById(profile.id);
        if (!userError && authResult.user?.email) {
          authEmail = authResult.user.email;
        }
      }
    } catch {
      return jsonError(503, "USERNAME_LOOKUP_UNAVAILABLE");
    }
  }

  try {
    const supabase = await createServerClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: authEmail,
      password: values.password,
    });

    if (error) {
      if (error.message.toLowerCase().includes("email not confirmed")) {
        return jsonError(403, "EMAIL_NOT_CONFIRMED");
      }
      return jsonError(401, "INVALID_CREDENTIALS");
    }

    const { data: authData } = await supabase.auth.getUser();
    return NextResponse.json(
      { ok: true, userId: authData.user?.id ?? null },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return jsonError(503, "AUTH_UNAVAILABLE");
  }
}
