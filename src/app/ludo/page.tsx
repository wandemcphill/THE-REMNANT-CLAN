import type { Metadata } from "next";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { LudoHubClient } from "@/components/ludo/LudoHubClient";
import { parseTab } from "@/lib/ludo/client/tabs";
import { ludoEnabled } from "@/lib/ludo/http";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ludo 3D | TRC",
  description: "Classic and Naija Ludo in 3D: quick matches, private rooms, tournaments and themes.",
};

export default async function LudoPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const user = await getServerAuthUser();
  return (
    <PageFrame width="wide">
      <PageHeader eyebrow="Games" title="Ludo 3D" description="Traditional Nigerian Ludo for 2-4 players. Play Classic or Naija rules, host rooms and tournaments, and collect themes." />
      <LudoHubClient isAuthenticated={Boolean(user)} initialEnabled={ludoEnabled()} initialTab={parseTab(tab)} />
    </PageFrame>
  );
}
