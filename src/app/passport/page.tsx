import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageFrame } from "@/components/layout/PageChrome";
import { ClanPassportClient } from "@/components/passport/ClanPassportClient";
import type { Profile } from "@/types/database";

export default async function PassportPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth?next=/passport&mode=login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) {
    redirect("/auth?next=/passport&mode=login");
  }

  return (
    <PageFrame>
      <ClanPassportClient profile={profile as Profile} />
    </PageFrame>
  );
}
