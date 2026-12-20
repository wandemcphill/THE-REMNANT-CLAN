import { randomUUID } from "node:crypto";
import { legalMovesFor } from "@/lib/games/ludo/match";
import type { TrcCoinPostTransactionInput, TrcCoinPostTransactionResult } from "@/lib/finance/types";
import type { CoinPoster, LudoLedgerDeps } from "./ledger";
import { LudoMatchService, type ClientAction } from "./match-service";
import { LudoMatchmakingService } from "./matchmaking";
import { InMemoryLudoStore } from "./memory-store";
import { LudoRoomService } from "./room-service";
import { LudoThemeService } from "./theme-service";
import { LudoTournamentService } from "./tournament-service";

process.env.TRC_LUDO_SESSION_SECRET ||= "test-secret-test-secret-123456";

/** In-memory coin ledger that mirrors the database wrapper's guarantees: idempotent, balanced, no overdraft. */
export class FakeCoin implements CoinPoster {
  balances = new Map<string, number>();
  txns = new Map<string, { id: string; input: TrcCoinPostTransactionInput }>();
  calls = 0;

  wallet(userId: string): string {
    return `user:${userId}:trc_coin`;
  }
  fund(userId: string, amount: number): void {
    this.balances.set(this.wallet(userId), amount);
  }
  bal(code: string): number {
    return this.balances.get(code) ?? 0;
  }
  walletBal(userId: string): number {
    return this.bal(this.wallet(userId));
  }

  async post(input: TrcCoinPostTransactionInput): Promise<TrcCoinPostTransactionResult> {
    this.calls += 1;
    const prior = this.txns.get(input.idempotency_key);
    if (prior) {
      return { ok: true, replayed: true, transaction_id: prior.id, reference: input.reference, status: "posted" as never };
    }
    const total = input.postings.reduce((a, p) => a + Number(p.amount), 0);
    if (Math.abs(total) > 1e-9) throw new Error(`unbalanced transaction (${total})`);
    for (const p of input.postings) {
      const code = p.account_code ?? "";
      const next = this.bal(code) + Number(p.amount);
      if (code.startsWith("user:") && next < 0) throw new Error("insufficient balance");
    }
    for (const p of input.postings) this.balances.set(p.account_code ?? "", this.bal(p.account_code ?? "") + Number(p.amount));
    const id = randomUUID();
    this.txns.set(input.idempotency_key, { id, input });
    return { ok: true, replayed: false, transaction_id: id, reference: input.reference, status: "posted" as never };
  }
}

export interface Ctx {
  store: InMemoryLudoStore;
  matches: LudoMatchService;
  mm: LudoMatchmakingService;
  rooms: LudoRoomService;
  tournaments: LudoTournamentService;
  themes: LudoThemeService;
  coin: FakeCoin;
  ledger: LudoLedgerDeps | null;
  clock: { t: number };
  users: Array<{ id: string; username: string; displayName: string; avatarUrl: string | null }>;
  tokens: Map<string, string>;
}

const hex = (n: number) => n.toString(16).padStart(12, "0");

export function setup(opts: { paid?: boolean; userCount?: number } = {}): Ctx {
  const clock = { t: 1_800_000_000_000 };
  const now = () => clock.t;
  const store = new InMemoryLudoStore(now);
  const coin = new FakeCoin();
  const ledger: LudoLedgerDeps | null = opts.paid ? { store, poster: coin, isEnabled: () => true } : null;
  const matches = new LudoMatchService({ store, now, settingsTtlMs: 0 });
  const rooms = new LudoRoomService({ store, matches, ledger, now });
  const tournaments = new LudoTournamentService({ store, matches, ledger, now });
  const themes = new LudoThemeService({ store, matches, ledger, now });
  matches.hooks = { onCompleted: (m) => rooms.onMatchEnded(m) };
  tournaments.attach();
  const mm = new LudoMatchmakingService({ store, matches, now });
  const users = Array.from({ length: opts.userCount ?? 40 }, (_, i) => ({
    id: `00000000-0000-4000-8000-${hex(i + 1)}`,
    username: `player${i + 1}`,
    displayName: `Player ${i + 1}`,
    avatarUrl: `https://images.example.test/profiles/${i + 1}.jpg`,
  }));
  for (const u of users) {
    store.addUser(u);
    if (opts.paid) coin.fund(u.id, 1000);
  }
  return { store, matches, mm, rooms, tournaments, themes, coin, ledger, clock, users, tokens: new Map() };
}

export async function tokenFor(ctx: Ctx, matchId: string, userId: string): Promise<string> {
  const key = `${matchId}:${userId}`;
  const cached = ctx.tokens.get(key);
  if (cached) return cached;
  const s = await ctx.matches.issueSession(matchId, userId);
  if (!s.ok) throw new Error(`session failed: ${s.code}`);
  ctx.tokens.set(key, s.token);
  return s.token;
}

let actionCounter = 0;
export const actionId = () => `act-${(actionCounter += 1).toString().padStart(10, "0")}`;

export async function actAs(ctx: Ctx, matchId: string, userId: string, action: ClientAction, extra: { expectedSeq?: number; clientActionId?: string; token?: string } = {}) {
  return ctx.matches.act({
    matchId,
    userId,
    token: extra.token ?? (await tokenFor(ctx, matchId, userId)),
    clientActionId: extra.clientActionId ?? actionId(),
    action,
    expectedSeq: extra.expectedSeq,
  });
}

/** Plays whichever human is on turn (first legal move) until the match ends. Returns the number of human actions. */
export async function playToEnd(ctx: Ctx, matchId: string, maxActions = 6000): Promise<number> {
  let n = 0;
  while (n < maxActions) {
    const m = await ctx.store.getMatch(matchId);
    if (!m || m.status !== "live") return n;
    const state = m.state;
    const player = state.players[state.currentPlayerIdx];
    if (player.isAi || !player.userId) throw new Error("computer turn left pending");
    if (state.phase === "waiting_roll") {
      const r = await actAs(ctx, matchId, player.userId, { type: "roll" });
      if (!r.ok) throw new Error(`roll rejected: ${r.code}`);
    } else {
      const mv = legalMovesFor(state)[0];
      const r = await actAs(ctx, matchId, player.userId, { type: "move", tokenIndex: mv.tokenIndex, dieIndex: mv.dieIndex });
      if (!r.ok) throw new Error(`move rejected: ${r.code}`);
    }
    n += 1;
  }
  throw new Error("match did not finish");
}

export function seatUser(ctx: Ctx, matchId: string, playerIdx: number): Promise<string> {
  return ctx.store.getMatch(matchId).then((m) => m!.state.players[playerIdx].userId as string);
}
