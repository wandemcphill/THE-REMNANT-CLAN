import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { BoardGamesClient } from "@/components/board-games/BoardGamesClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Checkers / Draughts | The Remnant Clan",
  description: "8×8 English Checkers and 10×10 International Draughts, solo or in a TRC room with 2D and 3D tabletop broadcast view.",
};

export default async function CheckersPage({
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
        title="Checkers / Draughts"
        description="8×8 English Checkers and 10×10 International Draughts with mandatory captures, 2D & 3D tabletop views, and TV broadcast mode."
      />
      <BoardGamesClient game="checkers" segments={segments} initialCode={code ?? ""} />
    </PageFrame>
  );
}
