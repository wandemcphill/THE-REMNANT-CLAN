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

  const owner = isPlatformOwnerRole((me as Profile).role);
  const [{ data: sponsors }, { data: operators }, { data: intermediaryPermissions }] =
    await Promise.all([
      supabase
        .from("trc_sponsors")
        .select(
          "id, company_name, slug, description, website, logo_url, social_links, products, business_details, is_active"
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("trc_sponsor_operators")
        .select("sponsor_id, user_id, role, can_manage_profile, can_spend_treasury"),
      owner
        ? supabase
            .from("trc_raffle_sponsor_permissions")
            .select(
              "id, actor_user_id, permission, scope, raffle_draw_id, revoked_at, created_at"
            )
            .is("revoked_at", null)
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] as never[] }),
    ]);

  let enrichedPerms = (intermediaryPermissions as never[]) || [];
  if (owner && enrichedPerms.length > 0) {
    const actorIds = Array.from(
      new Set(
        (intermediaryPermissions || []).map(
          (p: { actor_user_id: string }) => p.actor_user_id
        )
      )
    );
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, username, display_name, role")
      .in("id", actorIds);
    const byId = new Map((profiles || []).map((p) => [p.id, p]));
    enrichedPerms = (intermediaryPermissions || []).map(
      (p: {
        id: string;
        actor_user_id: string;
        permission: string;
        scope: string;
        raffle_draw_id: string | null;
        revoked_at: string | null;
        created_at?: string | null;
      }) => ({
        ...p,
        username: byId.get(p.actor_user_id)?.username ?? null,
        display_name: byId.get(p.actor_user_id)?.display_name ?? null,
        role: byId.get(p.actor_user_id)?.role ?? null,
      })
    ) as never[];
  }

  return (
    <PageFrame>
      <AdminSubNav viewerRole={(me as Profile).role} />
      <PageHeader
        eyebrow="Admin"
        title="Company sponsors"
        description="Manage company sponsor pages, operators, catalogue, company treasury, and chief-moderator raffle intermediary grants. Company funds never debit an operator's personal wallet."
      />
      <SponsorsAdminClient
        initialSponsors={(sponsors as never[]) || []}
        initialOperators={(operators as never[]) || []}
        initialIntermediaryPermissions={enrichedPerms}
        isPlatformOwner={owner}
      />
    </PageFrame>
  );
}
