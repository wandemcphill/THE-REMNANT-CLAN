import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getConnectionsDeps } from "@/lib/connections/runtime";
import {
  getPlatformIdentityStatus,
  startVerification,
} from "@/lib/connections/services/verification";
import { ConnectionsError } from "@/lib/connections/settings";
import type { VerificationSourceContext } from "@/lib/connections/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CONTEXTS = new Set<VerificationSourceContext>(["connections", "ajo", "trader"]);
const CALLBACK_PATHS: Record<VerificationSourceContext, string> = {
  connections: "/connections/profile?verification=complete",
  ajo: "/ajo?verification=complete",
  trader: "/traders/apply?verification=complete",
};

async function signedInUser() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

/** The status endpoint reads the same account-level identity record from all TRC products. */
export async function GET() {
  const user = await signedInUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sign in required" }, { status: 401 });
  try {
    // This is a platform identity service, not access to the Connections product itself.
    const deps = getConnectionsDeps({ admin: true });
    const verification = await getPlatformIdentityStatus(deps, user.id);
    return NextResponse.json({ ok: true, verification }, {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof ConnectionsError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    return NextResponse.json({ ok: false, error: "Identity verification is unavailable." }, { status: 503 });
  }
}

/** Starts or reuses the one Didit V3 session for this TRC account. Return paths are allowlisted. */
export async function POST(request: NextRequest) {
  const user = await signedInUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sign in required" }, { status: 401 });

  const body = await request.json().catch(() => ({})) as { sourceContext?: unknown };
  const sourceContext = String(body.sourceContext || "connections") as VerificationSourceContext;
  if (!CONTEXTS.has(sourceContext)) {
    return NextResponse.json({ ok: false, error: "Invalid verification source." }, { status: 400 });
  }

  try {
    const deps = getConnectionsDeps({ admin: true });
    const callbackUrl = new URL(CALLBACK_PATHS[sourceContext], request.nextUrl.origin).toString();
    const session = await startVerification(deps, user.id, callbackUrl, sourceContext);
    return NextResponse.json({
      ok: true,
      url: session.url,
      sessionId: session.sessionId,
      reused: Boolean(session.reused),
    }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof ConnectionsError) {
      return NextResponse.json({ ok: false, code: error.code, error: error.message }, { status: error.status });
    }
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : "Could not start identity verification.",
    }, { status: 503 });
  }
}
