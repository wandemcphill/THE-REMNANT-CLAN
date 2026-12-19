import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  TrcQuizArenaClientEntry,
  type TrcQuizArenaRouteInitial,
} from "@/components/games/trc-quiz-arena/TrcQuizArenaClientEntry";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "TRC Quiz Arena | The Remnant Clan",
  description:
    "Compete in Speed Challenge, Risk & Reward, and Elada Ladder (3 Stages, 12 Rungs, 1 Briefcase), backed by 22,000+ verified global trivia questions and live multiplayer elimination tournaments.",
};

function resolveQuizArenaRoute(
  segments: string[],
  searchParams: { spectateToken?: string; spectate?: string }
): TrcQuizArenaRouteInitial | null {
  const [first, second, ...rest] = segments;
  if (rest.length > 0) return null;

  const spectateToken =
    typeof searchParams.spectateToken === "string" &&
    /^[A-Za-z0-9_-]{8,128}$/.test(searchParams.spectateToken.trim())
      ? searchParams.spectateToken.trim()
      : undefined;

  if (!first) {
    return { view: "lobby" };
  }

  if (first === "profile") {
    return second ? null : { view: "profile" };
  }

  if (first === "tournaments") {
    if (!second) {
      return { view: "tournaments" };
    }
    if (!/^[a-zA-Z0-9_-]{3,80}$/.test(second)) {
      return null;
    }
    return {
      view: "tournaments",
      roomSlug: second,
      spectateToken,
    };
  }

  return null;
}

export default async function TrcQuizArenaPage({
  params,
  searchParams,
}: {
  params: Promise<{ segments?: string[] }>;
  searchParams: Promise<{ spectateToken?: string | string[]; spectate?: string | string[] }>;
}) {
  const { segments = [] } = await params;
  const sp = await searchParams;
  const spectateToken = Array.isArray(sp.spectateToken)
    ? sp.spectateToken[0]
    : sp.spectateToken;
  const spectate = Array.isArray(sp.spectate) ? sp.spectate[0] : sp.spectate;

  const initial = resolveQuizArenaRoute(segments, { spectateToken, spectate });
  if (!initial) {
    notFound();
  }

  return <TrcQuizArenaClientEntry initial={initial} />;
}
