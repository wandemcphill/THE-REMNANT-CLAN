import { NextResponse } from "next/server";
import {
  requireV1User,
  toV1AuthSessionDto,
} from "@/lib/finance/raffle-v1-server";

export const runtime = "nodejs";

/** Session refresh — reuses the existing Supabase cookie session. */
export async function POST() {
  const { error, user, profile } = await requireV1User();
  if (error) return error;
  if (!user || !profile) {
    return NextResponse.json({ authenticated: false, isMock: false }, { status: 401 });
  }
  return NextResponse.json(
    toV1AuthSessionDto({
      userId: profile.id,
      username: profile.username,
      displayName: profile.display_name || profile.username,
      role: profile.role,
    }),
  );
}
