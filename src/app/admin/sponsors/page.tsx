import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isClanAdmin } from "@/lib/clan-config";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { SponsorsAdminClient } from "@/components/admin/SponsorsAdminClient";
import type { Profile } from "@/types/database";

export default async function AdminSponsorsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?mode=login&next=/admin/sponsors");

  const { data: me } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (!me || !isClanAdmin((me as Profile).role)) redirect("/");

  const [{ data: sponsors }, { data: operators }] = await Promise.all([
    supabase
      .from("trc_sponsors")
      .select(
        "id, company_name, slug, description, website, logo_url, social_links, products, business_details, is_active"
      )
      .order("created_at", { ascending: false }),
    supabase
      .from("trc_sponsor_operators")
      .select("sponsor_id, user_id, role, can_manage_profile, can_spend_treasury"),
  ]);

  return (
    <PageFrame>
      <AdminSubNav />
      <PageHeader
        eyebrow="Admin"
        title="Company sponsors"
        description="Manage company sponsor pages, operators, catalogue, and company treasury. Company funds never debit an operator's personal wallet."
      />
      <SponsorsAdminClient
        initialSponsors={(sponsors as never[]) || []}
        initialOperators={(operators as never[]) || []}
        isPlatformOwner={isPlatformOwnerRole((me as Profile).role)}
      />
    </PageFrame>
  );
}
