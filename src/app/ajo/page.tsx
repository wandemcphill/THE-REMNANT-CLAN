import type { Metadata } from "next";
import { PageFrame } from "@/components/layout/PageChrome";
import { AjoHubClient } from "@/components/ajo/AjoHubClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "TRC Ajo / Isusu Circles | The Remnant Clan",
  description:
    "Rotational group savings native to The Remnant Clan with TRC Coin escrow locks, verifiable payout rotations, Ajo Flex sharing, and Rescue Seat protections.",
};

export default async function AjoPage() {
  return (
    <PageFrame width="wide">
      <AjoHubClient />
    </PageFrame>
  );
}
