import { createServiceRoleClient } from "@/lib/automation-auth";

/**
 * The persistent store already broadcasts `arena_state_changed` from Postgres.
 * The in-memory rehearsal store does not, so the other browser would wait for
 * the 15s poll. This sends the same event on that existing channel.
 */
export function notifyArenaStateChanged(matchId: string): void {
  if (process.env.VITEST) return;
  if (process.env.TRC_ARENA_DB_ENABLED === "1") return;
  if (process.env.TRC_ARENA_REHEARSAL_MODE !== "1") return;
  let admin: ReturnType<typeof createServiceRoleClient>;
  try {
    admin = createServiceRoleClient();
  } catch {
    return;
  }
  if (!admin) return;
  void (async () => {
    try {
      const channel = admin.channel(`arena:${matchId}:public`);
      await channel.send({
        type: "broadcast",
        event: "arena_state_changed",
        payload: { matchId },
      });
      await admin.removeChannel(channel);
    } catch {
      // The snapshot poll still refreshes the table.
    }
  })().catch(() => undefined);
}
