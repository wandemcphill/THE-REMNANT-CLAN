import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { redirect } from "next/navigation";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { createClient } from "@/lib/supabase/server";
import { isClanAdmin, isClanStaff } from "@/lib/clan-config";
import {
  TraderReviewClient,
  traderReviewRank,
  type TraderDocumentRow,
} from "@/components/finance/TraderReviewClient";
import type { TrcTraderProfile } from "@/lib/finance/types";
import type { Profile } from "@/types/database";

export default async function AdminTradersPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?mode=login&next=/admin/traders");

  const { data: me } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (!me || !isClanStaff((me as Profile).role)) redirect("/");

  const { data: profiles, error: profilesError } = await supabase
    .from("trc_trader_profiles")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  const traders = ((profiles || []) as TrcTraderProfile[]).sort(
    (a, b) => traderReviewRank(a.status) - traderReviewRank(b.status)
  );
  const ids = traders.map((trader) => trader.id);

  const { data: documents, error: docsError } = ids.length
    ? await supabase
        .from("trc_trader_documents")
        .select("id, trader_profile_id, doc_type, storage_path, mime_type, uploaded_at")
        .in("trader_profile_id", ids)
    : { data: [], error: null };

  return (
    <PageFrame>
      <AdminSubNav viewerRole={(me as Profile).role} />
      <PageHeader
        eyebrow="Admin"
        title="Trader KYC desk"
        description="Review applications manually. Document paths stay in the private trader bucket. Approval opens the trader wallet."
      />
      <TraderReviewClient
        traders={traders}
        documents={(documents || []) as TraderDocumentRow[]}
        loadError={profilesError?.message || docsError?.message || null}
        canVerifyIdentity={isClanAdmin((me as Profile).role)}
      />
    </PageFrame>
  );
}
