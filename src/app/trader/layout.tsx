import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageFrame } from "@/components/layout/PageChrome";
import { TraderDeskNav } from "@/components/finance/TraderDeskNav";
import type { TrcTraderProfile } from "@/lib/finance/types";

export default async function TraderLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?mode=login&next=/trader/dashboard");

  const { data: profile } = await supabase
    .from("trc_trader_profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!profile || (profile as TrcTraderProfile).status !== "approved") {
    redirect("/traders/apply");
  }

  const trader = profile as TrcTraderProfile;

  return (
    <PageFrame>
      <div className="mb-4 rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface)] px-4 py-3">
        <p className="trc-eyebrow">Approved Trader Desk</p>
        <p className="mt-0.5 font-display text-lg font-bold text-[var(--trc-ink)]">
          {trader.legal_name}
        </p>
        <p className="mt-0.5 text-xs text-[var(--trc-ink-muted)]">
          @{trader.username} · Nationality {trader.nationality || "—"} · Operates in{" "}
          {trader.country_of_operation || "—"}
        </p>
      </div>
      <TraderDeskNav />
      {children}
    </PageFrame>
  );
}
