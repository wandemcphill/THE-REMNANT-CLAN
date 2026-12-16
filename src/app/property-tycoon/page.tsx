import type { Metadata } from "next";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { PropertyTycoonHub } from "@/components/property-tycoon/PropertyTycoonHub";
import { getRuntimeTycoonService, propertyTycoonEnabled } from "@/lib/property-tycoon/http";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Lagos Property Tycoon | TRC",
  description: "Buy, develop and trade Lagos property in a 3D multiplayer board game.",
};

export default async function PropertyTycoonPage() {
  const user = await getServerAuthUser();
  let enabled = propertyTycoonEnabled();
  let realValueEnabled = false;
  if (enabled) {
    try {
      realValueEnabled = getRuntimeTycoonService().publicConfig().realValueEnabled;
    } catch {
      enabled = false;
    }
  }

  return (
    <PageFrame width="wide">
      <PageHeader
        eyebrow="Games"
        title="Lagos Property Tycoon"
        description="A 3D Lagos property board game for 2-6 players, with live spectators and tournaments."
      />
      <PropertyTycoonHub isAuthenticated={Boolean(user)} initialEnabled={enabled} initialRealValue={realValueEnabled} />
    </PageFrame>
  );
}
