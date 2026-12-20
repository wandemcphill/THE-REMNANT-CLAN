import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ConnectionsProvider } from "@/components/connections/ConnectionsProvider";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Connections | TRC",
  description: "Meet people for love, friendship and marriage on TRC. Explore every section publicly; participation is 18+ and privacy first.",
  robots: { index: true, follow: true },
};

export default async function ConnectionsLayout({ children }: { children: ReactNode }) {
  const user = await getServerAuthUser();
  return (
    <PageFrame width="wide">
      <PageHeader eyebrow="TRC" title="Connections" description="Love, friends and Nikah, for adults 18+, with privacy you control." />
      <ConnectionsProvider signedIn={Boolean(user)}>{children}</ConnectionsProvider>
    </PageFrame>
  );
}
