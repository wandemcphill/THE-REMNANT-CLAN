import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isClanAdmin } from "@/lib/clan-config";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { CommunicationsHubClient } from "@/components/admin/CommunicationsHubClient";
import type { Profile } from "@/types/database";

export default async function CommunicationsAdminPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?mode=login&next=/admin/communications");

  const { data: me } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (!me || !isClanAdmin((me as Profile).role)) redirect("/");

  const { data: messages } = await supabase.from("trc_comm_messages").select("status").limit(1000);
  const { data: settings } = await supabase.from("trc_comm_settings").select("test_mode").eq("id", "trc").maybeSingle();
  const totals = new Map<string, number>();
  for (const row of messages || []) {
    const status = String(row.status || "unknown");
    totals.set(status, (totals.get(status) || 0) + 1);
  }
  const counts = [...totals.entries()].map(([status, total]) => ({ status, total }));

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <AdminSubNav />
      <div className="mt-6 mb-6">
        <h1 className="font-serif text-3xl text-zinc-50">Communications hub</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Queue only. A message is not sent until dispatch records a provider acceptance.
          Sponsors cannot see contact details from this screen.
        </p>
      </div>
      <CommunicationsHubClient counts={counts} testMode={settings?.test_mode !== false} />
    </div>
  );
}
