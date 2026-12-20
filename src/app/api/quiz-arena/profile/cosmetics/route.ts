import { NextResponse } from "next/server";
import {
  getQuizArenaRuntime,
  resolveQuizArenaAuth,
  unauthorizedResponse,
} from "@/lib/quiz-arena/runtime";
import type {
  AvatarId,
  HostId,
  StudioNameplateId,
  StudioOutfitId,
} from "@/games/trc-quiz-arena/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await resolveQuizArenaAuth();
  if (!auth.userId) {
    return unauthorizedResponse("Sign in with your TRC account to save studio customisations.");
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  // Reject any attempt to supply a custom Quiz Arena username/display name
  if (typeof body.displayName === "string" || typeof body.playerName === "string") {
    return NextResponse.json(
      {
        ok: false,
        code: "NAME_IMMUTABLE",
        error: "Player names come strictly from your verified TRC account.",
      },
      { status: 400 }
    );
  }

  const rt = getQuizArenaRuntime();
  const res = await rt.cosmetics.updateCosmeticSelection({
    userId: auth.userId,
    avatarId: typeof body.avatarId === "string" ? (body.avatarId as AvatarId) : undefined,
    preferredHostId:
      typeof body.preferredHostId === "string" ? (body.preferredHostId as HostId) : undefined,
    outfitId: typeof body.outfitId === "string" ? (body.outfitId as StudioOutfitId) : undefined,
    nameplateId:
      typeof body.nameplateId === "string" ? (body.nameplateId as StudioNameplateId) : undefined,
  });

  if (!res.ok) {
    return NextResponse.json({ ok: false, error: res.error }, { status: res.status });
  }

  return NextResponse.json({ ok: true, ...res.bundle });
}
