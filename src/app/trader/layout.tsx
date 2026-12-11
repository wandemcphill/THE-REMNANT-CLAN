import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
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
      <PageHeader
        eyebrow="Trader desk"
        title={trader.legal_name}
        description={`@${trader.username} · Nationality ${trader.nationality || "—"} · Operates in ${trader.country_of_operation || "—"}`}
      />
      <TraderDeskNav />
      {children}
    </PageFrame>
  );
}
