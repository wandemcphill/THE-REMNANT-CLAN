import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { WhotArenaInitial } from "@/games/trc-whot-arena/WhotArenaApp";
import { WhotArenaClientEntry } from "../WhotArenaClientEntry";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "TRC WHOT ARENA | The Remnant Clan",
  description: "Nigerian Whot in a 3D lounge: practise vs 20 computer tiers, quick matches, rooms, competitions and tournaments.",
};

/**
 * /games/whot-arena                      lobby
 * /games/whot-arena/quick                quick match
 * /games/whot-arena/rooms[/<id|code>]    room browser / a specific room
 * /games/whot-arena/match/<id>           play or spectate a table (also /spectate/<id>)
 * /games/whot-arena/tournaments          tournament arena
 * /games/whot-arena/leaderboard | stats
 * Identity, wallet and results are always resolved server-side by the /api/whot routes.
 */
function resolve(segments: string[], code?: string): WhotArenaInitial | null {
  const [a, b, ...rest] = segments;
  if (rest.length > 0) return null;
  const id = b && /^[A-Za-z0-9_-]{3,64}$/.test(b) ? b : undefined;
  if (b && !id) return null;
  const c = code && /^[A-Za-z0-9]{3,16}$/.test(code) ? code : undefined;
  switch (a) {
    case undefined:
      return { view: "lobby" };
    case "quick":
      return b ? null : { view: "quick" };
    case "rooms":
      return { view: "rooms", roomRef: id, code: c };
    case "match":
    case "spectate":
      return id ? { view: "match", matchId: id, code: c } : null;
    case "tournaments":
      return { view: "tournaments", tournamentId: id };
    case "leaderboard":
      return b ? null : { view: "leaderboard" };
    case "stats":
      return b ? null : { view: "stats" };
    default:
      return null;
  }
}

export default async function WhotArenaPage({
  params,
  searchParams,
}: {
  params: Promise<{ segments?: string[] }>;
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  const { segments = [] } = await params;
  const sp = await searchParams;
  const code = Array.isArray(sp.code) ? sp.code[0] : sp.code;
  const initial = resolve(segments, code);
  if (!initial) notFound();
  return <WhotArenaClientEntry initial={initial} />;
}
