import { InboxView } from "@/components/connections/InboxView";

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <InboxView activeMatchId={id} />;
}
