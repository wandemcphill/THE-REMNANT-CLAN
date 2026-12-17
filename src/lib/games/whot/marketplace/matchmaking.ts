/**
 * WHOT COIN MATCHMAKER (Section 75 & 76).
 * Matches eligible human participants strictly on the EXACT same buy-in amount & player count.
 * Prevents computer opponents in paid matches and never silently changes stakes.
 */

import {
  PRIZE_PRESETS,
  calculatePrizePool,
  type PrizeDistributionFormula,
  type PrizePoolBreakdown,
} from '@/lib/games/whot/marketplace/finance';
import type { ITRCWalletService } from '@/lib/games/whot/marketplace/demoWallet';

export const QUICK_COIN_TIERS: readonly number[] = [
  0, // FREE
  100,
  200,
  500,
  1000,
  2000,
  5000,
  10000,
];

export type MatchmakingRegion = 'West Africa (Lagos)' | 'UK & Europe' | 'North America' | 'Global';

export interface MatchmakingTicket {
  ticketId: string;
  userId: string;
  displayName: string;
  avatarId: string;
  isComputer: boolean;
  buyInAmount: number;
  targetPlayerCount: number; // 2..6
  rulesetId: string;
  region: MatchmakingRegion;
  payoutFormula: PrizeDistributionFormula;
  termsConfirmed: boolean;
  status: 'queued' | 'matched' | 'cancelled';
  queuedAtSeq: number;
  matchedRoomId?: string;
}

export interface MatchedCoinGame {
  matchId: string;
  buyInAmount: number;
  targetPlayerCount: number;
  rulesetId: string;
  region: MatchmakingRegion;
  participants: MatchmakingTicket[];
  prizeBreakdown: PrizePoolBreakdown;
  containsComputers: false;
  createdAtUtc: string;
}

export class WhotCoinMatchmaker {
  private queue: MatchmakingTicket[] = [];
  private matchedGames: MatchedCoinGame[] = [];
  private seq = 1;
  private wallet?: ITRCWalletService;

  constructor(wallet?: ITRCWalletService) {
    this.wallet = wallet;
  }

  getActiveQueue(): readonly MatchmakingTicket[] {
    return this.queue.filter((t) => t.status === 'queued');
  }

  getMatchedGames(): readonly MatchedCoinGame[] {
    return this.matchedGames;
  }

  /**
   * Computes exact published financial terms before the user confirms entry.
   */
  previewTerms(
    buyInAmount: number,
    targetPlayerCount: number,
    formula: PrizeDistributionFormula = PRIZE_PRESETS.winner_takes_all
  ): PrizePoolBreakdown {
    return calculatePrizePool({
      buyInPerPlayer: buyInAmount,
      participantCount: targetPlayerCount,
      formula,
    });
  }

  /**
   * Enqueues a participant and attempts to form an exact-buy-in match.
   * Rejects computer opponents in paid matches and mismatched stakes.
   */
  enqueue(input: {
    userId: string;
    displayName: string;
    avatarId: string;
    isComputer?: boolean;
    buyInAmount: number;
    targetPlayerCount: number;
    rulesetId: string;
    region?: MatchmakingRegion;
    payoutFormula?: PrizeDistributionFormula;
    termsConfirmed: boolean;
  }): {
    ok: boolean;
    error?: string;
    ticket?: MatchmakingTicket;
    queuePosition?: number;
    matchedCount?: number;
    matchedGame?: MatchedCoinGame;
  } {
    const isComputer = Boolean(input.isComputer);
    const buyIn = Math.floor(input.buyInAmount);

    if (buyIn < 0) {
      return { ok: false, error: 'Buy-in amount cannot be negative.' };
    }
    if (input.targetPlayerCount < 2 || input.targetPlayerCount > 6) {
      return { ok: false, error: 'Matchmaking supports 2 to 6 participants.' };
    }
    if (buyIn > 0 && isComputer) {
      return {
        ok: false,
        error: 'Computer opponents are strictly prohibited in paid coin matchmaking.',
      };
    }
    if (buyIn > 0 && !input.termsConfirmed) {
      return {
        ok: false,
        error: 'Participants must confirm the published buy-in, 10% commission, and prize formula before entering.',
      };
    }

    // Prevent duplicate active queue entry for same user
    const existing = this.queue.find((t) => t.userId === input.userId && t.status === 'queued');
    if (existing) {
      return { ok: false, error: 'You are already queued in Whot Coin Matchmaker.' };
    }

    // Verify eligible balance before queuing for a paid match
    if (buyIn > 0 && this.wallet) {
      const check = this.wallet.verifyEligibleBalance(input.userId, buyIn);
      if (!check.eligible) {
        return { ok: false, error: check.reason ?? 'Insufficient TRC Coin balance.' };
      }
    }

    const formula = input.payoutFormula ?? PRIZE_PRESETS.winner_takes_all;
    const ticket: MatchmakingTicket = {
      ticketId: `mm_tkt_${this.seq++}`,
      userId: input.userId,
      displayName: input.displayName,
      avatarId: input.avatarId,
      isComputer,
      buyInAmount: buyIn,
      targetPlayerCount: input.targetPlayerCount,
      rulesetId: input.rulesetId,
      region: input.region ?? 'West Africa (Lagos)',
      payoutFormula: formula,
      termsConfirmed: input.termsConfirmed,
      status: 'queued',
      queuedAtSeq: this.seq,
    };

    this.queue.push(ticket);

    // Match ONLY participants with exact same buyInAmount, targetPlayerCount, rulesetId, and preset
    const compatible = this.queue.filter(
      (t) =>
        t.status === 'queued' &&
        t.buyInAmount === ticket.buyInAmount &&
        t.targetPlayerCount === ticket.targetPlayerCount &&
        t.rulesetId === ticket.rulesetId &&
        t.payoutFormula.presetId === ticket.payoutFormula.presetId &&
        (buyIn === 0 || !t.isComputer)
    );

    if (compatible.length >= ticket.targetPlayerCount) {
      const selected = compatible.slice(0, ticket.targetPlayerCount);
      const matchId = `trc_coin_match_${this.seq++}`;

      // Reserve buy-ins atomically via authoritative wallet adapter for paid matches
      if (buyIn > 0 && this.wallet) {
        const reservedUsers: string[] = [];
        for (const p of selected) {
          const res = this.wallet.reserveBuyIn(p.userId, matchId, buyIn);
          if (!res.ok) {
            this.wallet.refundMatchReservations(matchId, 'rollback_reservation_failure');
            return { ok: false, error: `Wallet reservation failed for ${p.displayName}: ${res.error}` };
          }
          reservedUsers.push(p.userId);
        }
      }

      for (const p of selected) {
        p.status = 'matched';
        p.matchedRoomId = matchId;
      }

      const matchedGame: MatchedCoinGame = {
        matchId,
        buyInAmount: buyIn,
        targetPlayerCount: ticket.targetPlayerCount,
        rulesetId: ticket.rulesetId,
        region: ticket.region,
        participants: selected,
        prizeBreakdown: calculatePrizePool({
          buyInPerPlayer: buyIn,
          participantCount: selected.length,
          formula,
        }),
        containsComputers: false,
        createdAtUtc: new Date().toISOString(),
      };
      this.matchedGames.push(matchedGame);

      return {
        ok: true,
        ticket,
        queuePosition: 1,
        matchedCount: selected.length,
        matchedGame,
      };
    }

    return {
      ok: true,
      ticket,
      queuePosition: compatible.length,
      matchedCount: compatible.length,
    };
  }

  /**
   * Cancels an active matchmaking ticket before match confirmation.
   */
  cancel(userId: string): { ok: boolean; error?: string } {
    const ticket = this.queue.find((t) => t.userId === userId && t.status === 'queued');
    if (!ticket) {
      return { ok: false, error: 'No active matchmaking queue entry found to cancel.' };
    }
    ticket.status = 'cancelled';
    return { ok: true };
  }
}
