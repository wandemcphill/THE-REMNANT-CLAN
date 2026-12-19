import { NextRequest, NextResponse } from "next/server";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import { withAuthenticatedMember } from "@/lib/boxing/runtime";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ fighterId: string }> },
) {
  const { fighterId } = await context.params;
  return withAuthenticatedMember(request, async ({ userId }) => {
    const res = await getBoxingEcosystemService().toggleFollowBoxer(userId, fighterId);
    return NextResponse.json({ ok: true, ...res });
  });
}
