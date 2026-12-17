import { BlueprintHub } from "@/components/connections/BlueprintHub";

export default async function BlueprintDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BlueprintHub initialOpenId={id} />;
}
