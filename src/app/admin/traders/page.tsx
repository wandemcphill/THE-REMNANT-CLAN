import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isClanStaff } from "@/lib/clan-config";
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
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-rose-300/80">Finance</p>
          <h1 className="mt-1 font-serif text-3xl text-zinc-50">Trader KYC desk</h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-400">
            Review applications manually. Document paths stay in the private trader bucket.
            Approval opens the trader wallet.
          </p>
        </div>
        <Link href="/admin/finance" className="text-sm text-amber-300 hover:underline">
          Control tower
        </Link>
      </div>
      <TraderReviewClient
        traders={traders}
        documents={(documents || []) as TraderDocumentRow[]}
        loadError={profilesError?.message || docsError?.message || null}
      />
    </div>
  );
}
