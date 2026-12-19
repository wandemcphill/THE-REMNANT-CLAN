import { redirect } from "next/navigation";
import { PageFrame } from "@/components/layout/PageChrome";
import { BoxingChampionshipHub } from "@/components/boxing/BoxingChampionshipHub";
import { pageMetadata } from "@/lib/seo";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata("/games/boxing");

export default async function BoxingChampionshipPage() {
  const user = await getServerAuthUser();
  if (!user) {
    redirect("/auth?mode=login&next=/games/boxing");
  }

  return (
    <PageFrame width="wide">
      <BoxingChampionshipHub />
    </PageFrame>
  );
}
