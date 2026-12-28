import { pageMetadata } from "@/lib/seo";
import { PageFrame } from "@/components/layout/PageChrome";
import { GamesCatalogueClient } from "@/components/games/GamesCatalogueClient";
import { getServerAuthUserId } from "@/lib/supabase/server";

export const metadata = pageMetadata("/games");

export default async function GamesHubPage() {
  // The catalogue only needs a signed-in boolean. Prefer verified JWT claims so
  // temporary Supabase Auth network failures cannot crash the public Games Hub.
  const userId = await getServerAuthUserId();

  return (
    <PageFrame width="wide">
      <GamesCatalogueClient isAuthenticated={Boolean(userId)} />
    </PageFrame>
  );
}
