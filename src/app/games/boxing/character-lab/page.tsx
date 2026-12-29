import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { PageFrame } from "@/components/layout/PageChrome";
import { getServerAuthUser } from "@/lib/supabase/server";
import { BoxerComparisonLab } from "@/games/trc-boxing/lab/BoxerComparisonLab";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "TRC Boxing Character A/B Lab",
  robots: { index: false, follow: false },
};

export default async function BoxingCharacterLabPage() {
  const user = await getServerAuthUser();
  if (!user) {
    redirect("/auth?mode=login&next=/games/boxing/character-lab");
  }

  return (
    <PageFrame width="wide">
      <BoxerComparisonLab />
    </PageFrame>
  );
}
