import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isClanAdmin } from "@/lib/clan-config";
import { getConnectionsDeps } from "@/lib/connections/runtime";
import {
  recordPlatformIdentityDecision,
} from "@/lib/connections/services/verification";
import { ConnectionsError } from "@/lib/connections/settings";
import type { VerificationSourceContext } from "@/lib/connections/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CONTEXTS = new Set<VerificationSourceContext>(["connections", "ajo", "trader"]);

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sign in required" }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (!isClanAdmin(profile?.role)) {
    return NextResponse.json({ ok: false, error: "Clan Admin or Founder access required" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({})) as {
    targetUserId?: unknown;
    decision?: unknown;
    reason?: unknown;
    sourceContext?: unknown;
    evidenceRef?: unknown;
  };
  const targetUserId = String(body.targetUserId || "").trim();
  const decision = body.decision === "rejected" ? "rejected" : body.decision === "verified" ? "verified" : null;
  const sourceContext = String(body.sourceContext || "") as VerificationSourceContext;
  const reason = String(body.reason || "").trim();
  if (!targetUserId || !decision || !CONTEXTS.has(sourceContext) || !reason) {
    return NextResponse.json({
      ok: false,
      error: "Target user, decision, product context and review reason are required.",
    }, { status: 400 });
  }

  try {
    const result = await recordPlatformIdentityDecision(
      getConnectionsDeps({ admin: true }),
      { id: user.id, role: String(profile?.role || "admin") },
      targetUserId,
      decision,
      reason,
      sourceContext,
      typeof body.evidenceRef === "string" ? body.evidenceRef : null,
    );
    return NextResponse.json({ ok: true, verification: result }, {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof ConnectionsError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : "Could not record identity decision.",
    }, { status: 500 });
  }
}
