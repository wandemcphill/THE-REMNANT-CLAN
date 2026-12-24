import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  TrcQuizArenaClientEntry,
  type TrcQuizArenaRouteInitial,
} from "@/components/games/trc-quiz-arena/TrcQuizArenaClientEntry";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "IELTS Prep Quiz | The Remnant Clan",
  description:
    "Practise IELTS-style English in Speed Challenge, Risk & Reward and Elada Ladder. Improve listening, reading, writing, speaking, grammar and vocabulary, and join English tournaments.",
};

function resolveRoute(
  segments: string[],
  searchParams: { spectateToken?: string }
): TrcQuizArenaRouteInitial | null {
  const [first, second, ...rest] = segments;
  if (rest.length > 0) return null;

  const spectateToken =
    typeof searchParams.spectateToken === "string" &&
    /^[A-Za-z0-9_-]{8,128}$/.test(searchParams.spectateToken.trim())
      ? searchParams.spectateToken.trim()
      : undefined;

  if (!first) return { view: "lobby" };
  if (first === "profile") return second ? null : { view: "profile" };
  if (first === "tournaments") {
    if (!second) return { view: "tournaments" };
    if (!/^[a-zA-Z0-9_-]{3,80}$/.test(second)) return null;
    return { view: "tournaments", roomSlug: second, spectateToken };
  }
  return null;
}

export default async function IeltsPrepQuizPage({
  params,
  searchParams,
}: {
  params: Promise<{ segments?: string[] }>;
  searchParams: Promise<{ spectateToken?: string | string[] }>;
}) {
  const { segments = [] } = await params;
  const sp = await searchParams;
  const spectateToken = Array.isArray(sp.spectateToken)
    ? sp.spectateToken[0]
    : sp.spectateToken;

  const initial = resolveRoute(segments, { spectateToken });
  if (!initial) notFound();

  return (
    <TrcQuizArenaClientEntry
      initial={initial}
      lockedCategory="english-language"
    />
  );
}
