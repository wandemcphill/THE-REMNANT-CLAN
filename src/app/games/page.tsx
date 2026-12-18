import { pageMetadata } from "@/lib/seo";
import { PageFrame } from "@/components/layout/PageChrome";
import { GamesCatalogueClient } from "@/components/games/GamesCatalogueClient";
import { getServerAuthUser } from "@/lib/supabase/server";

export const metadata = pageMetadata("/games");

export default async function GamesHubPage() {
  const user = await getServerAuthUser();

  return (
    <PageFrame width="wide">
      <GamesCatalogueClient isAuthenticated={Boolean(user)} />
    </PageFrame>
  );
}
