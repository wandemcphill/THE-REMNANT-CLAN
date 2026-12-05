import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import { DisputeDeskClient, type DisputeRow } from "@/components/finance/DisputeDeskClient";
import type { Profile } from "@/types/database";

export default async function AdminDisputesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?mode=login&next=/admin/disputes");

  const { data: me } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (!me || !isPlatformOwnerRole((me as Profile).role)) redirect("/");

  const { data, error } = await supabase
    .from("trc_p2p_disputes")
    .select(
      "id, order_id, reason, status, evidence_json, created_at, order:trc_p2p_orders!trc_p2p_disputes_order_id_fkey(id, direction, coin_qty, fiat_total, status, payment_method, proof_json, trader_user_id, customer_user_id)"
    )
    .in("status", ["open", "under_review"])
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-rose-300/80">Finance</p>
          <h1 className="mt-1 font-serif text-3xl text-zinc-50">Dispute desk</h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-400">
            Release sends escrow to the coin buyer. Refund returns it to the account that
            locked it. A written reason is required.
          </p>
        </div>
        <div className="flex gap-3 text-sm">
          <Link href="/admin/traders" className="text-amber-300 hover:underline">
            KYC desk
          </Link>
          <Link href="/admin/finance" className="text-amber-300 hover:underline">
            Control tower
          </Link>
        </div>
      </div>
      <DisputeDeskClient
        disputes={(data || []) as DisputeRow[]}
        loadError={error?.message ?? null}
      />
    </div>
  );
}
