import { NextRequest, NextResponse } from "next/server";
import { readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ fighterId: string }> },
) {
  const { fighterId } = await context.params;
  return withAuthenticatedMember(request, async ({ userId, service }) => {
    const body = await readJsonBody(request);
    if (!Array.isArray(body.techniqueIds)) {
      return NextResponse.json(
        { ok: false, error: "techniqueIds array is required.", code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }
    const ids = body.techniqueIds.filter((x): x is string => typeof x === "string");
    const fighter = await service.equipTechniques(userId, fighterId, ids);
    return NextResponse.json({ ok: true, fighter });
  });
}
