import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

import { PcError, type PcLeaderboardMetric } from "@/lib/penalty-clash/types";

const METRICS: PcLeaderboardMetric[] = ["wins", "goals", "saves", "win_streak", "tournament_wins"];

export async function GET(request: Request) {
  return withMember(request, async ({ svc }) => {
    const metric = (new URL(request.url).searchParams.get("metric") ?? "wins") as PcLeaderboardMetric;
    if (!METRICS.includes(metric)) throw new PcError("invalid_request", `metric must be one of ${METRICS.join(", ")}`, 400);
    return { metric, entries: await svc.leaderboard(metric) };
  });
}