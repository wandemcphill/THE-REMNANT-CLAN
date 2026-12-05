import { createHash, randomBytes } from "node:crypto";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { TrcFinanceError } from "@/lib/finance/ledger";

function requireService() {
  const client = createServiceRoleClient();
  if (!client) throw new TrcFinanceError("Service role required for raffle draw");
  return client;
}

/** Commit-reveal seed: store commit before selection, reveal after. */
export function generateDrawSeed(): { seed: string; commit: string } {
  const seed = randomBytes(32).toString("hex");
  const commit = createHash("sha256").update(seed).digest("hex");
  return { seed, commit };
}

/**
 * Ticket-weighted selection without Math.random.
 * After a user wins once, their remaining tickets are removed from the pool.
 */
export function selectWinnersSecure(params: {
  seed: string;
  winnerCount: number;
  tickets: Array<{ id: string; user_id: string }>;
}): Array<{ ticket_id: string; user_id: string; rank: number }> {
  const pool = [...params.tickets];
  const winners: Array<{ ticket_id: string; user_id: string; rank: number }> = [];
  let counter = 0;

  while (winners.length < params.winnerCount && pool.length > 0) {
    const digest = createHash("sha256")
      .update(`${params.seed}:${counter}`)
      .digest();
    const idx = Number(digest.readBigUInt64BE(0) % BigInt(pool.length));
    const pick = pool[idx];
    winners.push({
      ticket_id: pick.id,
      user_id: pick.user_id,
      rank: winners.length + 1,
    });
    for (let i = pool.length - 1; i >= 0; i -= 1) {
      if (pool[i].user_id === pick.user_id) pool.splice(i, 1);
    }
    counter += 1;
  }

  return winners;
}

export async function executeRaffleDraw(drawId: string) {
  const service = requireService();
  const { data: draw, error } = await service
    .from("trc_raffle_draws")
    .select("*")
    .eq("id", drawId)
    .maybeSingle();
  if (error || !draw) throw new TrcFinanceError("Draw not found");

  const { data: tickets, error: tErr } = await service
    .from("trc_raffle_tickets")
    .select("id, user_id")
    .eq("draw_id", drawId)
    .order("created_at", { ascending: true });
  if (tErr) throw new TrcFinanceError(tErr.message);

  const list = tickets || [];
  const distinctUsers = new Set(list.map((t) => t.user_id));

  if (distinctUsers.size < draw.winner_count) {
    // Published policy: cancel and refund all tickets
    for (const userId of distinctUsers) {
      const userTickets = list.filter((t) => t.user_id === userId);
      const refundQty = userTickets.length * Number(draw.ticket_price);
      const accounts = await service.rpc("trc_coin_ensure_user_accounts", {
        p_user_id: userId,
        p_as_trader: false,
      });
      const walletCode = (accounts.data as { wallet_code: string }).wallet_code;
      // Move prize+fee portions back via raffle_pool path: prize_payable+fee → user
      const fee = refundQty * 0.1;
      const prize = refundQty - fee;
      await service.rpc("trc_coin_post_transaction", {
        p_payload: {
          idempotency_key: `raffle-refund:${drawId}:${userId}`,
          reference: `RAFFLE-REFUND-${drawId.slice(0, 8)}-${userId.slice(0, 8)}`,
          reason: "raffle_refund",
          source_tag: "raffle_refund",
          actor_user_id: userId,
          postings: [
            { account_code: "platform:trc_coin:prize_payable", amount: -prize },
            { account_code: "platform:trc_coin:fee", amount: -fee },
            { account_code: walletCode, amount: refundQty },
          ],
        },
      });
    }

    await service
      .from("trc_raffle_draws")
      .update({ status: "cancelled_refunded" })
      .eq("id", drawId);

    return { status: "cancelled_refunded" as const, reason: "insufficient_distinct_accounts" };
  }

  const { seed, commit } = generateDrawSeed();
  await service
    .from("trc_raffle_draws")
    .update({ seed_commit: commit, status: "closed" })
    .eq("id", drawId);

  const winners = selectWinnersSecure({
    seed,
    winnerCount: draw.winner_count,
    tickets: list,
  });

  const payoutEach =
    draw.distribution === "equal"
      ? Number(draw.prize_pool) / winners.length
      : null;

  for (const winner of winners) {
    const amount =
      payoutEach != null
        ? payoutEach
        : Number(draw.prize_pool) / winners.length;
    const accounts = await service.rpc("trc_coin_ensure_user_accounts", {
      p_user_id: winner.user_id,
      p_as_trader: false,
    });
    const walletCode = (accounts.data as { wallet_code: string }).wallet_code;
    const settle = await service.rpc("trc_coin_post_transaction", {
      p_payload: {
        idempotency_key: `raffle-payout:${drawId}:${winner.rank}`,
        reference: `RAFFLE-WIN-${drawId.slice(0, 8)}-${winner.rank}`,
        reason: "raffle_prize",
        source_tag: "raffle_prize",
        actor_user_id: winner.user_id,
        counterparty_user_id: winner.user_id,
        postings: [
          { account_code: "platform:trc_coin:prize_payable", amount: -amount },
          { account_code: walletCode, amount },
        ],
      },
    });

    await service.from("trc_raffle_results").insert({
      draw_id: drawId,
      rank: winner.rank,
      ticket_id: winner.ticket_id,
      winner_user_id: winner.user_id,
      payout_amount: amount,
      payout_txn_id: (settle.data as { transaction_id: string })?.transaction_id,
    });
  }

  await service
    .from("trc_raffle_draws")
    .update({
      seed_reveal: seed,
      status: "settled",
    })
    .eq("id", drawId);

  return { status: "settled" as const, winners };
}
