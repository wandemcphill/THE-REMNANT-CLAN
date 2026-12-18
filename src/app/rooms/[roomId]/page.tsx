import { permanentRedirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * Permanent shareable link alias so both `/rooms/<idOrCode>` and canonical
 * `/ajo/rooms/<idOrCode>` resolve identically with zero conflict.
 */
export default async function LegacyRoomShareRedirect({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  permanentRedirect(`/ajo/rooms/${encodeURIComponent(roomId)}`);
}
