import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccountAgeStatus, recordAgeAttestation, recordAdultSelfDeclaration } from "@/lib/age";

export const dynamic = "force-dynamic";

/**
 * GET /api/age-attestation
 * Returns the authenticated TRC account's canonical age eligibility status.
 * NEVER returns raw date_of_birth.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, code: "UNAUTHENTICATED", error: "Sign in required." },
      { status: 401 },
    );
  }

  try {
    const status = await getAccountAgeStatus(user.id);
    return NextResponse.json({ ok: true, status });
  } catch (err) {
    console.error("[age-attestation] GET failed:", err);
    return NextResponse.json(
      { ok: false, code: "SERVICE_UNAVAILABLE", error: "Age service temporarily unavailable." },
      { status: 503 },
    );
  }
}

/**
 * POST /api/age-attestation
 * Records the user's one-time central TRC date-of-birth attestation.
 * Locks both adult (18+) and underage (<18) dates globally so users are never asked twice
 * and minors cannot retry across features.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, code: "UNAUTHENTICATED", error: "Sign in required." },
      { status: 401 },
    );
  }

  let body: { dateOfBirth?: unknown; source?: unknown; declareAdult?: unknown } = {};
  try {
    body = (await request.json()) as { dateOfBirth?: unknown; source?: unknown; declareAdult?: unknown };
  } catch {
    return NextResponse.json(
      { ok: false, code: "INVALID_BODY", error: "Invalid request payload." },
      { status: 400 },
    );
  }

  if (body.declareAdult === true) {
    const declarationSource =
      body.source === "giveaway" || body.source === "raffle" ? body.source : "general";
    try {
      const res = await recordAdultSelfDeclaration(user.id, declarationSource);
      if (!res.ok) {
        return NextResponse.json(
          { ok: false, code: res.code, error: res.message, status: res.status ?? null },
          { status: res.httpStatus },
        );
      }
      return NextResponse.json({ ok: true, created: res.created, status: res.status });
    } catch (err) {
      console.error("[age-attestation] adult declaration failed:", err);
      return NextResponse.json(
        { ok: false, code: "SERVICE_UNAVAILABLE", error: "Could not save your 18+ declaration." },
        { status: 503 },
      );
    }
  }

  const dob = typeof body.dateOfBirth === "string" ? body.dateOfBirth.trim() : "";
  const source =
    body.source === "connections" || body.source === "japa" ? body.source : "central";

  try {
    const res = await recordAgeAttestation(user.id, dob, source, {
      syncConnectionsTable: source === "connections",
    });
    if (!res.ok) {
      return NextResponse.json(
        {
          ok: false,
          code: res.code,
          error: res.message,
          status: res.status ?? null,
        },
        { status: res.httpStatus },
      );
    }
    return NextResponse.json({
      ok: true,
      created: res.created,
      status: res.status,
    });
  } catch (err) {
    console.error("[age-attestation] POST failed:", err);
    return NextResponse.json(
      { ok: false, code: "SERVICE_UNAVAILABLE", error: "Could not save age declaration." },
      { status: 503 },
    );
  }
}
