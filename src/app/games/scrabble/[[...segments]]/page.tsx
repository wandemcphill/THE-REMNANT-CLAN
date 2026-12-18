import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { BoardGamesClient } from "@/components/board-games/BoardGamesClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Scrabble | The Remnant Clan",
  description: "Play Scrabble solo or in a TRC room. Free tables and TRC Coin wagers use the clan wallet.",
};

export default async function ScrabblePage({
  params,
  searchParams,
}: {
  params: Promise<{ segments?: string[] }>;
  searchParams: Promise<{ code?: string }>;
}) {
  const { segments = [] } = await params;
  const { code } = await searchParams;
  if (segments.length > 2) notFound();
  return (
    <PageFrame width="wide">
      <PageHeader
        eyebrow="TRC Board Games"
        title="Scrabble"
        description="15×15 tournament board, 100-tile bag, Nigerian & English dictionaries, private racks, and authoritative TRC Coin tables."
      />
      <BoardGamesClient game="scrabble" segments={segments} initialCode={code ?? ""} />
    </PageFrame>
  );
}
