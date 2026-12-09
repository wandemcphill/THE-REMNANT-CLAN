import { normalizeCoinAmount } from "@/lib/finance/money";

/**
 * One gift attempt keeps one idempotency key until the server accepts it.
 * trc_send_gift replays that key for the same sender and will not debit again.
 * A new amount, beneficiary, contestant entry, programme, or content target
 * is a different attempt. Public anonymity is not part of the attempt: a retry
 * must not become a second debit because the member toggled "hide my name".
 */
export type GiftAttemptIntent = {
  beneficiaryProfileId: string;
  amount: string;
  boxApplicationId?: string | null;
  programmeCode?: string | null;
  contentType?: string | null;
  contentId?: string | null;
};

export type GiftAttempt = {
  intentId: string;
  idempotencyKey: string;
};

export function canonicalGiftAmount(amount: string): string | null {
  try {
    const normalized = normalizeCoinAmount(amount);
    if (normalized === "0" || normalized.startsWith("-")) return null;
    return normalized;
  } catch {
    return null;
  }
}

export function giftIntentId(intent: GiftAttemptIntent): string | null {
  const amount = canonicalGiftAmount(intent.amount);
  const beneficiary = intent.beneficiaryProfileId.trim();
  if (!amount || !beneficiary) return null;
  const boxApplicationId = (intent.boxApplicationId ?? "").trim();
  const programmeCode = boxApplicationId
    ? ""
    : (intent.programmeCode ?? "").trim() || "standard_member_gift";
  return [
    beneficiary,
    amount,
    boxApplicationId,
    programmeCode,
    (intent.contentType ?? "").trim(),
    (intent.contentId ?? "").trim(),
  ].join("|");
}

export function mintGiftIdempotencyKey(
  beneficiaryProfileId: string,
  amount: string,
  random: string
): string {
  const key = `gift:${beneficiaryProfileId.trim()}:${amount}:${random}`;
  if (key.length < 8 || !random.trim()) {
    throw new Error("gift idempotency key is too short");
  }
  return key;
}

/** Reuse the open attempt when the intent is unchanged. Otherwise mint. */
export function resolveGiftAttempt(
  current: GiftAttempt | null,
  intent: GiftAttemptIntent,
  random: string
): GiftAttempt {
  const intentId = giftIntentId(intent);
  if (!intentId) {
    throw new Error("Enter a valid TRC amount");
  }
  if (current?.intentId === intentId) return current;
  const amount = canonicalGiftAmount(intent.amount);
  if (!amount) throw new Error("Enter a valid TRC amount");
  return {
    intentId,
    idempotencyKey: mintGiftIdempotencyKey(intent.beneficiaryProfileId, amount, random),
  };
}
