import type { Metadata } from "next";
import Link from "next/link";
import { PageFrame } from "@/components/layout/PageChrome";
import { PropertyTycoonPlayClient } from "@/components/property-tycoon/PropertyTycoonPlayClient";
import { getRuntimeTycoonService, giftRecipientsForMatch, propertyTycoonEnabled } from "@/lib/property-tycoon/http";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Lagos Property Tycoon - Match | TRC",
};

export default async function PropertyTycoonMatchPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  const user = await getServerAuthUser();

  let enabled = propertyTycoonEnabled();
  let realValueEnabled = false;
  let giftRecipients: { userId: string; name: string }[] = [];
  if (enabled) {
    try {
      realValueEnabled = getRuntimeTycoonService().publicConfig().realValueEnabled;
      giftRecipients = await giftRecipientsForMatch(decodeURIComponent(matchId), user?.id);
    } catch {
      enabled = false;
    }
  }

  if (!enabled) {
    return (
      <PageFrame width="wide">
        <section className="trc-sheet space-y-2 rounded-2xl p-5">
          <h1 className="text-lg font-bold">Property Tycoon is not available</h1>
          <p className="text-sm text-[var(--trc-ink-muted)]">The game is switched off on this server.</p>
          <Link href="/property-tycoon" className="trc-gold-btn inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold">
            Back
          </Link>
        </section>
      </PageFrame>
    );
  }

  return (
    <PageFrame width="wide">
      <PropertyTycoonPlayClient matchId={decodeURIComponent(matchId)} realValueEnabled={realValueEnabled} viewerUserId={user?.id} giftRecipients={giftRecipients} />
    </PageFrame>
  );
}
