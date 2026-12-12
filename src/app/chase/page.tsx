import { PageFrame } from "@/components/layout/PageChrome";
import { ChaseHubClient } from "@/components/games/ChaseHubClient";
import { getRuntimeArenaService } from "@/lib/arena/http-handlers";
import type { ArenaMatchSummary } from "@/lib/arena/server-service";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ChasePage() {
  const user = await getServerAuthUser();
  let initialMatches: ArenaMatchSummary[] = [];

  try {
    const service = getRuntimeArenaService();
    const all = await service.listMatches({ limit: 30 });
    initialMatches = all.filter((m) => m.gameType === "chase").slice(0, 12);
  } catch {
    initialMatches = [];
  }

  return (
    <PageFrame width="wide">
      <ChaseHubClient
        isAuthenticated={Boolean(user)}
        initialMatches={initialMatches}
      />
    </PageFrame>
  );
}
