import { notFound } from "next/navigation";
import { PageFrame } from "@/components/layout/PageChrome";
import { PublicBoxerProfileClient } from "@/components/boxing/PublicBoxerProfileClient";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import { getBoxingService } from "@/lib/boxing/runtime";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function PublicBoxerPage({
  params,
}: {
  params: Promise<{ fighterId: string }>;
}) {
  const { fighterId } = await params;
  const user = await getServerAuthUser();
  const profile = await getBoxingEcosystemService().getExtendedPublicProfile(fighterId);
  if (!profile) notFound();

  const myFighters = user ? await getBoxingService().listFighters(user.id) : [];

  return (
    <PageFrame width="wide">
      <PublicBoxerProfileClient
        initialProfile={profile}
        myFighters={myFighters}
        isAuthenticated={Boolean(user)}
      />
    </PageFrame>
  );
}
