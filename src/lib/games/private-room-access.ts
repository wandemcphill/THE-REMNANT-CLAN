import { createServiceRoleClient } from "@/lib/automation-auth";

export type PrivateRoomGame = "whot" | "scrabble" | "checkers" | "ludo";

export async function hasApprovedPrivateRoomRequest(
  game: PrivateRoomGame,
  roomId: string,
  userId: string,
): Promise<boolean> {
  const db = createServiceRoleClient();
  if (!db || !userId || userId === "guest") return false;
  const { data, error } = await db
    .from("trc_game_private_room_requests")
    .select("id")
    .eq("game", game)
    .eq("room_id", roomId)
    .eq("requester_user_id", userId)
    .eq("status", "approved")
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw new Error(`Private room access lookup failed: ${error.message}`);
  return Boolean(data);
}
