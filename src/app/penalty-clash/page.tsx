import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageFrame } from "@/components/layout/PageChrome";
import { PenaltyClashHub } from "@/components/penalty-clash/PenaltyClashHub";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Penalty Clash | TRC Arena",
  description: "3D penalty shootouts: play the computer, friends, career sessions and tournaments.",
};

export default async function PenaltyClashPage() {
  const user = await getServerAuthUser();
  if (!user) redirect("/auth?mode=login&next=/penalty-clash");
  return (
    <PageFrame width="wide">
      <PenaltyClashHub />
    </PageFrame>
  );
}
