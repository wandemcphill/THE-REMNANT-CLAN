import { createClient } from "@/lib/supabase/server";
import { CreatorClinicClient } from "@/components/clinic/CreatorClinicClient";
import type { CoachingBooking, LiveAlert, Profile } from "@/types/database";
import { isClanStaff } from "@/lib/clan-config";
import { SupportHubNav } from "@/components/clan/ClanHubNavs";
import { PageFrame } from "@/components/layout/PageChrome";

export default async function CreatorClinicPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: alerts },
    { data: bellCount },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("live_alerts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase.rpc("get_live_bell_subscribers_count"),
  ]);

  let currentUser: Profile | null = null;
  let myBookings: CoachingBooking[] = [];
  let staffQueue: CoachingBooking[] = [];

  if (user) {
    const [{ data: me }, { data: mine }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("coaching_bookings")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ]);

    currentUser = (me as Profile | null) ?? null;
    myBookings = (mine || []) as CoachingBooking[];

    if (isClanStaff(currentUser?.role)) {
      const { data: allBookings } = await supabase
        .from("coaching_bookings")
        .select(
          "*, creator:profiles!coaching_bookings_user_id_fkey(username, display_name, avatar_url, role)"
        )
        .order("created_at", { ascending: false })
        .limit(50);
      staffQueue = (allBookings || []) as CoachingBooking[];
    }
  }

  return (
    
    <PageFrame>
      <SupportHubNav activeTab="clinic" />
    <CreatorClinicClient
      currentUser={currentUser}
      myBookings={myBookings}
      staffQueue={staffQueue}
      recentAlerts={(alerts || []) as LiveAlert[]}
      bellSubscriberCount={Number(bellCount ?? 0)}
    />
    </PageFrame>
  );
}
