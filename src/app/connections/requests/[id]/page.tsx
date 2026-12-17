import { RequestsHub } from "@/components/connections/RequestsHub";

export default async function RequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RequestsHub focusId={id} />;
}
