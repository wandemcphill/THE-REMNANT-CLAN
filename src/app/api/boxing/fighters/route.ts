import { NextRequest, NextResponse } from "next/server";
import { readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";
import { validateCreateFighterInput } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId, service }) => {
    const fighters = await service.listFighters(userId);
    return NextResponse.json({ ok: true, fighters });
  });
}

export async function POST(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId, service }) => {
    const body = await readJsonBody(request);
    const parsed = validateCreateFighterInput(body);
    if (!parsed.ok) {
      return NextResponse.json({ ok: false, error: parsed.error, code: "VALIDATION_ERROR" }, { status: 400 });
    }
    const fighter = await service.createFighter(userId, parsed.data);
    return NextResponse.json({ ok: true, fighter }, { status: 201 });
  });
}
