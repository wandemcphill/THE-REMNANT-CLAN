import { describe, expect, it } from "vitest";
import { calculatePrizePool, WINNER_TAKES_ALL } from "./finance";
import { MemoryBoardStore, MemoryCoinPoster } from "./memory-store";
import { openEntry, refundEntry, settleMatch, BOARD_ESCROW, BOARD_FEE } from "./ledger";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function ledgerHarness() {
  const poster = new MemoryCoinPoster();
  poster.setBalance(`user:${A}:trc_coin:daily_bonus`, 8);
  poster.setBalance(`user:${A}:trc_coin:referral`, 2);
  poster.setBalance(`user:${A}:trc_coin`, 10);
  poster.setBalance(`user:${B}:trc_coin`, 10);
  const store = new MemoryBoardStore(poster);
  let now = 1_700_000_000_000;
  return { poster, store, deps: { poster, store, realValue: () => true, now: () => ++now } };
}

describe("board game restricted reward wallet source tracking", () => {
  it("debits Daily Bonus, then Referral, then ordinary and refunds those exact sources", async () => {
    const { poster, deps } = ledgerHarness();
    const opened = await openEntry(deps, { userId: A, sourceType: "queue", sourceId: "refund-case", stake: 15 });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.entry).toMatchObject({ dailyBonusStake: 8, referralStake: 2, stake: 15 });
    expect(poster.balance(`user:${A}:trc_coin:daily_bonus`)).toBe(0);
    expect(poster.balance(`user:${A}:trc_coin:referral`)).toBe(0);
    expect(poster.balance(`user:${A}:trc_coin`)).toBe(5);

    const refunded = await refundEntry(deps, opened.entry.id);
    expect(refunded.ok).toBe(true);
    expect(poster.balance(`user:${A}:trc_coin:daily_bonus`)).toBe(8);
    expect(poster.balance(`user:${A}:trc_coin:referral`)).toBe(2);
    expect(poster.balance(`user:${A}:trc_coin`)).toBe(10);
  });

  it("keeps restricted prize shares within the winning payout when commission rounding is material", async () => {
    const { poster, store, deps } = ledgerHarness();
    poster.setBalance(`user:${A}:trc_coin:daily_bonus`, 5);
    poster.setBalance(`user:${A}:trc_coin:referral`, 0);
    poster.setBalance(`user:${A}:trc_coin`, 0);
    poster.setBalance(`user:${B}:trc_coin:daily_bonus`, 0);
    poster.setBalance(`user:${B}:trc_coin:referral`, 5);
    poster.setBalance(`user:${B}:trc_coin`, 0);
    const a = await openEntry(deps, { userId: A, sourceType: "queue", sourceId: "round-a", stake: 5 });
    const b = await openEntry(deps, { userId: B, sourceType: "queue", sourceId: "round-b", stake: 5 });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    a.entry.status = "in_match";
    b.entry.status = "in_match";
    await store.saveEntry(a.entry);
    await store.saveEntry(b.entry);
    const prize = calculatePrizePool({ buyInPerPlayer: 5, participantCount: 2, formula: WINNER_TAKES_ALL, commissionBps: 1000 });
    const result = await settleMatch(deps, {
      matchId: "board-rounded-restricted-split",
      game: "checkers",
      prize,
      ranking: [{ userId: A, position: 1 }, { userId: B, position: 2 }],
      entries: [a.entry, b.entry],
      explicitPayouts: new Map([[A, prize.netPrizePool]]),
    });
    expect(result.ok).toBe(true);
    expect(poster.balance(`user:${A}:trc_coin:daily_bonus`)).toBe(4);
    expect(poster.balance(`user:${A}:trc_coin:referral`)).toBe(5);
    expect(poster.balance(`user:${A}:trc_coin:withdrawable_prize`)).toBe(0);
    expect(poster.balance(BOARD_ESCROW)).toBe(0);
    expect(poster.balance(BOARD_FEE)).toBe(1);
  });

  it("pays the restricted portions back to restricted buckets after a win", async () => {
    const { poster, store, deps } = ledgerHarness();
    const a = await openEntry(deps, { userId: A, sourceType: "queue", sourceId: "settle-a", stake: 10 });
    const b = await openEntry(deps, { userId: B, sourceType: "queue", sourceId: "settle-b", stake: 10 });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    a.entry.status = "in_match";
    b.entry.status = "in_match";
    await store.saveEntry(a.entry);
    await store.saveEntry(b.entry);
    const prize = calculatePrizePool({ buyInPerPlayer: 10, participantCount: 2, formula: WINNER_TAKES_ALL, commissionBps: 1000 });
    const result = await settleMatch(deps, {
      matchId: "board-restricted-split",
      game: "checkers",
      prize,
      ranking: [{ userId: A, position: 1 }, { userId: B, position: 2 }],
      entries: [a.entry, b.entry],
      explicitPayouts: new Map([[A, prize.netPrizePool]]),
    });
    expect(result.ok).toBe(true);
    expect(poster.balance(`user:${A}:trc_coin:daily_bonus`)).toBe(8);
    expect(poster.balance(`user:${A}:trc_coin:referral`)).toBe(2);
    expect(poster.balance(`user:${A}:trc_coin:withdrawable_prize`)).toBe(8);
    expect(poster.balance(`user:${B}:trc_coin:withdrawable_prize`)).toBe(0);
    expect(poster.balance(BOARD_ESCROW)).toBe(0);
    expect(poster.balance(BOARD_FEE)).toBe(2);
  });
});
