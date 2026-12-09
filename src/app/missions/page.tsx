import { createClient } from "@/lib/supabase/server";
import { MissionsClient } from "@/components/missions/MissionsClient";
import type { Mission, Profile } from "@/types/database";
import { PageFrame } from "@/components/layout/PageChrome";

export default async function MissionsPage() {
  const supabase = await createClient();
  const [
    {
      data: { user },
    },
    { data: missions },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("missions")
      .select("*")
      .eq("is_active", true)
      .order("points_reward", { ascending: false }),
  ]);

  let currentUser: Profile | null = null;
  let completedMissionIds: string[] = [];

  if (user) {
    const today = new Date().toISOString().slice(0, 10);
    const [{ data: me }, { data: done }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("user_missions")
        .select("mission_id")
        .eq("user_id", user.id)
        .eq("completed_date", today),
    ]);
    currentUser = (me as Profile | null) ?? null;
    completedMissionIds = (done || []).map((d) => d.mission_id);
  }

  return (
    
    <PageFrame>
    <MissionsClient
      currentUser={currentUser}
      missions={(missions || []) as Mission[]}
      completedMissionIds={completedMissionIds}
    />
    </PageFrame>
  );
}
