import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isClanAdmin } from "@/lib/clan-config";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { CampaignsAdminClient } from "@/components/admin/CampaignsAdminClient";
import type { Profile } from "@/types/database";

export default async function AdminCampaignsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?mode=login&next=/admin/campaigns");

  const { data: me } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (!me || !isClanAdmin((me as Profile).role)) redirect("/");

  const { data: campaigns } = await supabase
    .from("trc_promotional_campaigns")
    .select(
      "id, code, title, description, campaign_type, reward_amount, budget_total, budget_reserved, max_recipients, recipients_funded, status, instructions, target_url, evidence_requirements, verification_method, starts_at, ends_at"
    )
    .order("created_at", { ascending: false });

  return (
    <PageFrame>
      <AdminSubNav viewerRole={(me as Profile).role} />
      <PageHeader
        eyebrow="Admin"
        title="Promotional campaigns"
        description="Configure tasks, review evidence, and approve promotional rewards once. Click receipts are not verified completion."
      />
      <CampaignsAdminClient
        initialCampaigns={(campaigns as never[]) || []}
        canCloseCampaigns={isPlatformOwnerRole((me as Profile).role)}
      />
    </PageFrame>
  );
}
