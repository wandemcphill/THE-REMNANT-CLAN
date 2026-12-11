import { NextResponse } from "next/server";

/**
 * Render (and other hosts) HTTP health check.
 * Intentionally dependency-free: no Supabase or secret reads.
 */
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: "the-remnant-clan",
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
