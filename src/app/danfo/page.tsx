import { DanfoGameClient } from "@/components/danfo/DanfoGameClient";
import { PublicGamePreviewPage } from "@/components/games/PublicGamePreviewPage";
import { danfoSchemaErrorResponse } from "@/lib/danfo/schemaErrors";
import { createClient, getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "TRC Danfo | The Remnant Clan",
  description: "Drive a Lagos commercial transport career inside The Remnant Clan — Korope, Yellow Danfo, Keke Napep, and BRT.",
};

export default async function DanfoPage() {
  const user = await getServerAuthUser();
  if (!user) {
    return <PublicGamePreviewPage game="danfo" returnPath="/danfo" />;
  }

  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("username, display_name")
    .eq("id", user.id)
    .maybeSingle();

  const careers = await supabase.from("trc_danfo_careers").select("player_id").limit(1);
  const seasons = await supabase.from("trc_danfo_season_results").select("player_id").limit(1);
  const cloudCareerReady =
    !danfoSchemaErrorResponse(careers.error) && !danfoSchemaErrorResponse(seasons.error);

  const username = profile?.username || "driver";
  const displayName = profile?.display_name || username;

  return (
    <DanfoGameClient
      playerId={user.id}
      username={username}
      displayName={displayName}
      cloudCareerReady={cloudCareerReady}
    />
  );
}
