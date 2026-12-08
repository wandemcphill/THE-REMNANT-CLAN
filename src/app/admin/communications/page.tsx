import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isClanAdmin } from "@/lib/clan-config";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { CommunicationsHubClient, type CommOverview } from "@/components/admin/CommunicationsHubClient";
import type { Profile } from "@/types/database";

export default async function CommunicationsAdminPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?mode=login&next=/admin/communications");

  const { data: me } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (!me || !isClanAdmin((me as Profile).role)) redirect("/");

  const { data } = await supabase.rpc("trc_comm_admin_overview", {
    p_channel: null,
    p_event_type: null,
    p_context_id: null,
    p_from: null,
    p_to: null,
  });

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <AdminSubNav />
      <div className="mt-6 mb-6">
        <h1 className="font-serif text-3xl text-zinc-50">Communications hub</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Counts cover the whole queue. A queued row is not delivered, and provider acceptance is not a delivery receipt.
          Sponsors cannot open this builder or read member contact details from it.
        </p>
      </div>
      <CommunicationsHubClient initial={(data || {}) as CommOverview} />
    </div>
  );
}
