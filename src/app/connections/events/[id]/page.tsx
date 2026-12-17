import { RequestsHub } from "@/components/connections/RequestsHub";

export default async function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RequestsHub events focusId={id} />;
}
