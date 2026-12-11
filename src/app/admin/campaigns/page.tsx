import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { resolveAdminPageGate } from "@/lib/auth/admin-page-gate";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { CampaignsAdminClient } from "@/components/admin/CampaignsAdminClient";
import type { Profile } from "@/types/database";

export default async function AdminCampaignsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: me } = user
    ? await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle()
    : { data: null };

  const currentUser = me as Profile | null;
  const gate = resolveAdminPageGate({
    userId: user?.id,
    role: currentUser?.role,
    required: "clan_admin",
    nextPath: "/admin/campaigns",
  });

  if (gate.status === "unauthenticated") {
    redirect(gate.signInHref);
  }
  if (gate.status === "forbidden" || !currentUser) {
    return (
      <PageFrame>
        <AccessDeniedState
          required="clan_admin"
          description="Promotional campaign administration is limited to Mumcy Imisi and chief moderators."
        />
      </PageFrame>
    );
  }

  const [{ data: campaigns }, { data: sponsors }] = await Promise.all([
    supabase
      .from("trc_promotional_campaigns")
      .select(
        "id, code, title, description, campaign_type, reward_amount, budget_total, budget_reserved, max_recipients, recipients_funded, status, instructions, target_url, evidence_requirements, verification_method, starts_at, ends_at, sponsor_id"
      )
      .order("created_at", { ascending: false }),
    supabase
      .from("trc_sponsors")
      .select("id, company_name, slug, is_active")
      .order("company_name", { ascending: true }),
  ]);

  return (
    <PageFrame>
      <AdminSubNav viewerRole={currentUser.role} />
      <PageHeader
        eyebrow="Admin"
        title="Promotional campaigns"
        description="Configure tasks, link company sponsors, review evidence, and approve promotional rewards once. Click receipts are not verified completion."
      />
      <CampaignsAdminClient
        initialCampaigns={(campaigns as never[]) || []}
        sponsors={(sponsors as never[]) || []}
        canCloseCampaigns={isPlatformOwnerRole(currentUser.role)}
      />
    </PageFrame>
  );
}
