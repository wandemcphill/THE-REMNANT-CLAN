export function noteWriteError(
  current: string | null,
  error: { message?: string } | null | undefined
): string | null {
  if (current) return current;
  return error?.message ?? null;
}

export function fanoutQueueResult(
  fanout: unknown,
  fanoutError: { message: string } | null
): { ok: boolean; blocked: boolean; reason: string | null } {
  if (fanoutError) return { ok: false, blocked: false, reason: fanoutError.message };
  if (!fanout || typeof fanout !== "object") {
    return { ok: false, blocked: false, reason: "fanout was not accepted" };
  }
  const row = fanout as { ok?: boolean; blocked?: boolean; reason?: string };
  if (row.blocked === true || row.ok !== true) {
    return {
      ok: false,
      blocked: row.blocked === true,
      reason: row.reason || "fanout was not accepted",
    };
  }
  return { ok: true, blocked: false, reason: null };
}

export function tiktokSyncAccepted(input: {
  synced: number;
  syncedAffiliates: number;
  failed: number;
}): boolean {
  return input.failed === 0;
}

/** WhatsApp, SMS, and email need a provider id before status can be "sent". */
export function channelRequiresProviderMessageId(channel: string | undefined | null): boolean {
  return channel === "whatsapp" || channel === "sms" || channel === "email";
}

/**
 * Provider HTTP success alone is not acceptance when the channel needs a message id
 * for webhook correlation. Push and in-app use different proof.
 */
export function providerAcceptanceOk(input: {
  channel?: string | null;
  ok: boolean;
  providerMessageId?: string | null;
}): boolean {
  if (!input.ok) return false;
  if (!channelRequiresProviderMessageId(input.channel)) return true;
  return Boolean(input.providerMessageId && String(input.providerMessageId).trim());
}

/** Admin summary: acceptance is not delivery. */
export function deliveryTruthFromCounts(counts: Record<string, number> | undefined | null): {
  pending: number;
  processing: number;
  accepted: number;
  delivered: number;
  read: number;
  failed: number;
  suppressed: number;
  /** Terminal failed + suppressed (not auto-retried). */
  terminalFailures: number;
} {
  const c = counts || {};
  const n = (key: string) => Number(c[key] || 0);
  const failed = n("failed");
  const suppressed = n("suppressed");
  return {
    pending: n("pending"),
    processing: n("processing"),
    accepted: n("sent"),
    delivered: n("delivered"),
    read: n("read"),
    failed,
    suppressed,
    terminalFailures: failed + suppressed,
  };
}
