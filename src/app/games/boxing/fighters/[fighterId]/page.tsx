import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function LegacyBoxerProfileRedirect({
  params,
}: {
  params: Promise<{ fighterId: string }>;
}) {
  const { fighterId } = await params;
  redirect(`/boxing/fighters/${encodeURIComponent(fighterId)}`);
}
