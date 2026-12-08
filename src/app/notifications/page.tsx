import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageFrame } from "@/components/layout/PageChrome";
import { NotificationsClient } from "@/components/notifications/NotificationsClient";
import type { TrcNotification } from "@/types/database";

export default async function NotificationsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?next=/notifications");

  const { data } = await supabase
    .from("trc_notifications")
    .select("*")
    .eq("recipient_user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <PageFrame width="read">
      <NotificationsClient initialItems={(data || []) as TrcNotification[]} />
    </PageFrame>
  );
}
