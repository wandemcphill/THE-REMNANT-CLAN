import { PageFrame } from "@/components/layout/PageChrome";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isClanStaff } from "@/lib/clan-config";
import type { Profile } from "@/types/database";
import { StaffResetDesk } from "@/components/admin/StaffResetDesk";

export default async function StaffResetPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?next=/admin/resets&mode=login");

  const { data: me } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  const profile = me as Profile | null;
  if (!profile || !isClanStaff(profile.role)) redirect("/");

  const { data: requests } = await supabase
    .from("password_reset_requests")
    .select("id, username, status, created_at")
    .in("status", ["pending", "approved"])
    .order("created_at", { ascending: false })
    .limit(40);

  return (
    
    <PageFrame>
    <StaffResetDesk
      requests={(requests || []) as { id: string; username: string; status: string; created_at: string }[]}
      viewerRole={profile.role}
    />
    </PageFrame>
  );
}
