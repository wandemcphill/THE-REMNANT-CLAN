import { redirect } from "next/navigation";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { ArenaRehearsalBenchClient } from "@/components/arena/ArenaRehearsalBenchClient";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { isClanAdmin } from "@/lib/clan-config";
import { createClient, getServerAuthUser } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export default async function AdminArenaPreviewPage() {
  const user = await getServerAuthUser();
  if (!user) redirect("/auth?mode=login&next=/admin/arena-preview");

  const supabase = await createClient();
  const { data: me } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (!me || !isClanAdmin((me as Pick<Profile, "role">).role)) {
    redirect("/");
  }

  return (
    <PageFrame width="wide">
      <AdminSubNav viewerRole={(me as Pick<Profile, "role">).role} />
      <PageHeader
        eyebrow="Admin"
        title="Arena preview"
        description="Isolated rehearsal bench for arena engines and spectator projection. No production wallet or live-table writes."
      />
      <ArenaRehearsalBenchClient />
    </PageFrame>
  );
}
