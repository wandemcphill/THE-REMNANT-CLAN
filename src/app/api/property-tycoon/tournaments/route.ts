import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  getRuntimeTournamentService,
  readJson,
  readLimited,
  requireUser,
  respond,
  withService,
} from "@/lib/property-tycoon/http";

export const runtime = "nodejs";

/** Open and live Property Tycoon tournaments (public metadata only). */
export async function GET(request: Request) {
  const limited = readLimited(request);
  if (limited) return limited;
  return withService(async () => {
    const db = createServiceRoleClient();
    if (!db) return NextResponse.json({ ok: true, tournaments: [] });
    const { data, error } = await db
      .from("trc_tournaments")
      .select("id,title,status,starts_at,created_at")
      .eq("game_type", "property_tycoon")
      .in("status", ["registration", "live"])
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) return NextResponse.json({ ok: false, error: "Could not load tournaments" }, { status: 500 });
    return NextResponse.json({ ok: true, tournaments: data ?? [] });
  });
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  return withService(async () =>
    respond(
      await getRuntimeTournamentService().create(user.userId, user.isStaff, {
        title: String(body.title ?? ""),
        maxEntrants: typeof body.maxEntrants === "number" ? body.maxEntrants : undefined,
      })
    )
  );
}