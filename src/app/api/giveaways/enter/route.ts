import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * POST /api/giveaways/enter
 *
 * Keep giveaway-entry RPC calls same-origin. This avoids relying on every
 * member's browser being able to reach the Supabase REST host directly.
 * The RPC still runs with the member's own authenticated session and keeps
 * its database-side 18+ and one-entry-per-account checks.
 */
export async function POST(request: Request) {
  let body: { giveawayId?: unknown };

  try {
    body = (await request.json()) as { giveawayId?: unknown };
  } catch {
    return NextResponse.json(
      { ok: false, code: "INVALID_BODY", error: "Invalid entry request. Please try again." },
      { status: 400 },
    );
  }

  const giveawayId =
    typeof body.giveawayId === "string" ? body.giveawayId.trim() : "";

  if (!UUID_PATTERN.test(giveawayId)) {
    return NextResponse.json(
      { ok: false, code: "INVALID_GIVEAWAY", error: "This giveaway link is invalid. Refresh the page and try again." },
      { status: 400 },
    );
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { ok: false, code: "UNAUTHENTICATED", error: "Sign in to enter this giveaway." },
        { status: 401 },
      );
    }

    const { data, error } = await supabase.rpc("trc_sponsored_giveaway_enter", {
      p_giveaway_id: giveawayId,
    });

    if (error) {
      const expectedUserError =
        error.code === "P0001" ||
        error.code === "42501" ||
        error.code === "23505";
      const status =
        error.code === "42501"
          ? 403
          : error.message.toLowerCase().includes("entries are closed")
            ? 409
            : expectedUserError
              ? 400
              : 503;

      if (status >= 500) {
        console.error("[giveaway-entry] Supabase RPC failed:", {
          userId: user.id,
          giveawayId,
          code: error.code,
          message: error.message,
        });
        return NextResponse.json(
          {
            ok: false,
            code: "ENTRY_SERVICE_UNAVAILABLE",
            error: "TRC could not confirm your entry right now. Your entry has not been confirmed. Please retry.",
          },
          { status },
        );
      }

      return NextResponse.json(
        { ok: false, code: error.code ?? "ENTRY_REJECTED", error: error.message },
        { status },
      );
    }

    return NextResponse.json({ ok: true, entry: data });
  } catch (error) {
    console.error("[giveaway-entry] Request failed:", error);
    return NextResponse.json(
      {
        ok: false,
        code: "ENTRY_SERVICE_UNAVAILABLE",
        error: "TRC could not reach the entry service. Your entry has not been confirmed. Please retry.",
      },
      { status: 503 },
    );
  }
}
