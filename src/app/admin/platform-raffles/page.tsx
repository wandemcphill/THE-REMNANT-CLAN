import { redirect } from "next/navigation";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { resolveAdminPageGate } from "@/lib/auth/admin-page-gate";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { PlatformSponsoredRafflesAdmin } from "@/components/admin/PlatformSponsoredRafflesAdmin";
import { pageMetadata } from "@/lib/seo";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import type { Profile } from "@/types/database";

export const metadata = pageMetadata("/admin/platform-raffles");
export const dynamic = "force-dynamic";

export default async function AdminPlatformRafflesPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: me } = user ? await supabase.rpc("trc_get_my_profile") : { data: null };
  const currentUser = me as unknown as Profile | null;
  const gate = resolveAdminPageGate({ userId: user?.id, role: currentUser?.role, required: "clan_admin", nextPath: "/admin/platform-raffles" });
  if (gate.status === "unauthenticated") redirect(gate.signInHref);
  if (gate.status === "forbidden" || !currentUser) return <PageFrame><AccessDeniedState required="clan_admin" description="Only platform administrators can create and manage platform-sponsored raffles." /></PageFrame>;

  const db = supabase as any;
  const owner = isPlatformOwnerRole(currentUser.role);
  const [{ data: raffles }, { data: account }] = await Promise.all([
    db.from("trc_platform_sponsored_raffles").select("id,title,description,prize_pool,winner_count,prize_per_winner,entry_fee,status,draw_at,entries_count,seed_commit").order("created_at", { ascending: false }).limit(100),
    owner ? db.from("trc_coin_accounts").select("id").eq("code", "platform:trc_coin:treasury").maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const { data: projection } = owner && account
    ? await db.from("trc_coin_balance_projections").select("balance").eq("account_id", account.id).maybeSingle()
    : { data: null };

  return (
    <PageFrame>
      <AdminSubNav viewerRole={currentUser.role} />
      <PageHeader eyebrow="Admin · Raffle Management" title="Platform-sponsored raffles" description="Publish paid-entry raffles funded by the platform treasury. Configure the entry requirement, prize pool, number of winners and draw time. Every account receives one entry." />
      <PlatformSponsoredRafflesAdmin initialRaffles={(raffles || []) as never[]} treasuryBalance={owner ? Number(projection?.balance ?? 0) : null} />
    </PageFrame>
  );
}
