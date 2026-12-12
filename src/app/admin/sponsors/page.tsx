import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { resolveAdminPageGate } from "@/lib/auth/admin-page-gate";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { SponsorsAdminClient } from "@/components/admin/SponsorsAdminClient";
import type { Profile } from "@/types/database";

export default async function AdminSponsorsPage() {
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
    nextPath: "/admin/sponsors",
  });

  if (gate.status === "unauthenticated") {
    redirect(gate.signInHref);
  }
  if (gate.status === "forbidden" || !currentUser) {
    return (
      <PageFrame>
        <AccessDeniedState
          required="clan_admin"
          description="Company sponsor administration is limited to Mumcy Imisi and chief moderators."
        />
      </PageFrame>
    );
  }

  const owner = isPlatformOwnerRole(currentUser.role);
  const [
    { data: sponsors },
    { data: operators },
    { data: intermediaryPermissions },
    { data: treasuryEvents },
    { data: raffleDraws },
  ] = await Promise.all([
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
    supabase
      .from("trc_company_treasury_events")
      .select("id, sponsor_id, event_type, amount, actor_user_id, reference, created_at")
      .order("created_at", { ascending: false })
      .limit(30),
    owner
      ? supabase
          .from("trc_raffle_draws")
          .select("id, weekday, status, draw_at, ticket_price")
          .in("status", ["scheduled", "open", "closed"])
          .order("draw_at", { ascending: false })
          .limit(25)
      : Promise.resolve({ data: [] as never[] }),
  ]);

  // Enrich operators & intermediary permissions with profile usernames on initial SSR load.
  const lookupIds = Array.from(
    new Set([
      ...((operators || []) as Array<{ user_id: string }>).map((o) => o.user_id),
      ...((intermediaryPermissions || []) as Array<{ actor_user_id: string }>).map(
        (p) => p.actor_user_id
      ),
    ])
  );
  const { data: lookupProfiles } = lookupIds.length
    ? await supabase
        .from("profiles")
        .select("id, username, display_name, role")
        .in("id", lookupIds)
    : {
        data: [] as Array<{
          id: string;
          username: string;
          display_name: string | null;
          role: string;
        }>,
      };
  const byId = new Map((lookupProfiles || []).map((p) => [p.id, p]));

  const enrichedOperators = ((operators || []) as Array<{
    sponsor_id: string;
    user_id: string;
    role: string;
    can_manage_profile?: boolean;
    can_spend_treasury?: boolean;
  }>).map((o) => ({
    ...o,
    username: byId.get(o.user_id)?.username ?? null,
    display_name: byId.get(o.user_id)?.display_name ?? null,
  }));

  const enrichedPerms = ((intermediaryPermissions || []) as Array<{
    id: string;
    actor_user_id: string;
    permission: string;
    scope: string;
    raffle_draw_id: string | null;
    revoked_at: string | null;
    created_at?: string | null;
  }>).map((p) => ({
    ...p,
    username: byId.get(p.actor_user_id)?.username ?? null,
    display_name: byId.get(p.actor_user_id)?.display_name ?? null,
    role: byId.get(p.actor_user_id)?.role ?? null,
  }));

  return (
    <PageFrame>
      <AdminSubNav viewerRole={currentUser.role} />
      <PageHeader
        eyebrow="Admin"
        title="Company sponsors"
        description="Manage company sponsor pages, operators, catalogue, company treasury, and chief-moderator raffle intermediary grants. Company funds never debit an operator's personal wallet."
      />
      <SponsorsAdminClient
        initialSponsors={(sponsors as never[]) || []}
        initialOperators={enrichedOperators}
        initialIntermediaryPermissions={enrichedPerms}
        initialTreasuryEvents={(treasuryEvents as never[]) || []}
        initialRaffleDraws={(raffleDraws as never[]) || []}
        isPlatformOwner={owner}
      />
    </PageFrame>
  );
}
