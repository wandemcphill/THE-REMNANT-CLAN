import { NextRequest, NextResponse } from "next/server";
import { readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";
import { validateRecordMatchInput } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId, service }) => {
    const body = await readJsonBody(request);
    const parsed = validateRecordMatchInput(body);
    if (!parsed.ok) {
      return NextResponse.json({ ok: false, error: parsed.error, code: "VALIDATION_ERROR" }, { status: 400 });
    }
    const result = await service.recordMatch(userId, parsed.data);
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  });
}
