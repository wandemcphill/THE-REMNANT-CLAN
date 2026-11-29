import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminCommandClient } from "@/components/admin/AdminCommandClient";
import type { ClanSettings, Profile } from "@/types/database";
import { isClanAdmin } from "@/lib/clan-config";

export default async function AdminPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/auth");

  const { data: me } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  const currentUser = me as Profile | null;
  if (!currentUser || !isClanAdmin(currentUser.role)) {
    redirect("/");
  }

  const [{ data: settings }, { data: members }, { data: inquiries }, { data: verifications }] =
    await Promise.all([
      supabase.from("clan_settings").select("*").eq("id", "trc").maybeSingle(),
      supabase
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("ad_inquiries")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("verification_requests")
        .select("*, user:profiles!verification_requests_user_id_fkey(username, display_name)")
        .eq("status", "pending")
        .order("created_at", { ascending: false }),
    ]);

  return (
    <AdminCommandClient
      currentUser={currentUser}
      settings={
        (settings as ClanSettings | null) ?? {
          id: "trc",
          clan_name: "The Remnant Clan",
          short_code: "TRC",
          founder_name: "Mumcy Imisi",
          founder_tiktok_handle: "@mumcyimisiioluwa",
          founder_tiktok_url: "https://www.tiktok.com/@mumcyimisiioluwa",
          is_live_now: true,
          live_title: "Mumcy Imisi LIVE",
          live_stream_url: "https://www.tiktok.com/@mumcyimisiioluwa/live",
          baseline_community_reach: 64200,
          updated_at: new Date().toISOString(),
        }
      }
      members={(members || []) as Profile[]}
      inquiries={inquiries || []}
      pendingVerifications={verifications || []}
    />
  );
}
