import {
  CAPITALIST_TOPUP_PACKS,
  PROPERTY_BY_ID,
  SEASONAL_ROTATION,
  TILE_COUNT,
  TRAFFIC_ZONE_BY_ID,
  BOARD_TILES,
} from "./catalogue";
import { calculateRent, computeStandings, computeStateHash, ownedPropertyIds, valuePlayerAssets } from "./economy";
import type {
  SnapshotPlayer,
  SnapshotProperty,
  TycoonIntentType,
  TycoonSnapshot,
  TycoonState,
  ViewerRole,
} from "./types";

export interface ViewerContext {
  role: ViewerRole;
  /** Authenticated user id for players; undefined for spectators. */
  userId?: string;
}

function availableActionsFor(state: TycoonState, userId: string | undefined): TycoonIntentType[] {
  if (!userId) return [];
  const me = state.players.find((p) => p.id === userId);
  if (!me || me.isBankrupt || state.status === "COMPLETED") return [];
  if (state.status === "PAUSED") return ["MARK_READY_TO_RESUME"];
  const acts: TycoonIntentType[] = ["PROPOSE_TRADE", "RESPOND_TRADE", "CANCEL_TRADE", "FORFEIT_MATCH"];
  if (state.pause.status === "ACTIVE") acts.push("REQUEST_PAUSE");
  if (state.pause.status === "PAUSE_REQUESTED") acts.push("APPROVE_PAUSE", "DENY_PAUSE");
  if (state.currentPlayerId !== userId) return acts;
  switch (state.turnPhase) {
    case "AWAITING_ROLL":
      if (me.prison) acts.push("PAY_PRISON_BAIL", "ROLL_PRISON_ESCAPE", "SERVE_PRISON_TURN");
      else acts.push("ROLL_DICE");
      acts.push("UPGRADE_PROPERTY", "SELL_BUILDING", "INSTALL_UTILITY", "TOGGLE_MORTGAGE");
      break;
    case "AWAITING_ACTION":
      acts.push("BUY_PROPERTY", "DECLINE_PROPERTY", "END_TURN", "UPGRADE_PROPERTY", "SELL_BUILDING", "INSTALL_UTILITY", "TOGGLE_MORTGAGE");
      break;
    case "AWAITING_EVENT":
      acts.push("RESOLVE_EVENT_CHOICE");
      break;
    case "AWAITING_DEBT":
      acts.push("PAY_DEBT", "DECLARE_BANKRUPTCY", "SELL_BUILDING", "TOGGLE_MORTGAGE");
      break;
    default:
      break;
  }
  return acts;
}

/**
 * Build the only state a client is ever allowed to see.
 *
 * Leak boundary:
 *  - the RNG seed/counter, processed-action ids and the audit (CASH_MOVED) stream are never included;
 *  - event options are only sent to the player the decision belongs to;
 *  - trades are only sent to the two parties (never to spectators or third players);
 *  - top-up amounts and wallet/escrow data are not part of the match snapshot at all.
 */
export function projectTycoonForViewer(state: TycoonState, viewer: ViewerContext, nowMs: number): TycoonSnapshot {
  const isPlayer = viewer.role === "player" && state.players.some((p) => p.id === viewer.userId);
  const viewerId = isPlayer ? viewer.userId! : null;
  const standings = state.result?.standings ?? computeStandings(state);

  const players: SnapshotPlayer[] = state.players.map((p) => {
    const v = valuePlayerAssets(state, p.id);
    const debt = p.pendingDebt?.amount ?? 0;
    return {
      id: p.id,
      seat: p.seat,
      name: p.name,
      archetype: p.archetype,
      colorHex: p.colorHex,
      cash: p.cash,
      debt,
      tileIndex: p.tileIndex,
      prison: p.prison
        ? {
            prisonId: p.prison.prisonId,
            vehicleId: p.prison.vehicleId,
            turnsRemaining: p.prison.turnsRemaining,
            bailAmount: p.prison.bailAmount,
          }
        : null,
      skipTurns: p.skipTurns,
      isBankrupt: p.isBankrupt,
      connected: p.connected,
      propertyIds: ownedPropertyIds(state, p.id),
      netWorth: p.cash + v.propertyValue + v.buildingValue - debt,
      hasPendingMove: p.pendingMove !== null,
    };
  });

  const properties: Record<string, SnapshotProperty> = {};
  for (const [id, prop] of Object.entries(state.properties)) {
    properties[id] = {
      ownerId: prop.ownerId,
      level: prop.level,
      utilities: [...prop.utilities],
      mortgaged: prop.mortgaged,
      rent: calculateRent(id, prop),
    };
  }

  const ev = state.activeEvent;
  const showChoices = !!ev && isPlayer && ev.targetPlayerId === viewerId;

  const intervalMs = state.config.seasonIntervalSec * 1000;
  const nextWindowInMs = Math.max(0, (state.season.opened + 1) * intervalMs - state.playClockMs);
  const me = viewerId ? state.players.find((p) => p.id === viewerId) : undefined;
  const myDue = !!me && me.seasonDue.some((w) => !me.seasonSettled.includes(w));

  const remainingMs =
    state.config.objective === "TIMED_CHAMPIONSHIP" && state.config.durationSec > 0
      ? Math.max(0, state.config.durationSec * 1000 - state.playClockMs)
      : null;

  const snapshot: TycoonSnapshot = {
    schema: "trc.property-tycoon.snapshot/1",
    matchId: state.matchId,
    snapshotVersion: state.version,
    stateHash: computeStateHash(state),
    serverTimeMs: nowMs,
    status: state.status,
    turnPhase: state.turnPhase,
    round: state.round,
    room: {
      mode: state.config.mode,
      objective: state.config.objective,
      prizeStructure: state.config.prizeStructure,
      durationSec: state.config.durationSec,
      realValue: state.config.closedPot,
      platformFeePct: state.config.platformFeePct,
    },
    clock: {
      playClockMs: state.playClockMs,
      remainingMs,
      turnDeadlineInMs:
        state.turnDeadlinePlayMs === null || state.status !== "ACTIVE"
          ? null
          : Math.max(0, state.turnDeadlinePlayMs - state.playClockMs),
    },
    viewer: { role: isPlayer ? "player" : "spectator", playerId: viewerId, availableActions: availableActionsFor(state, viewerId ?? undefined) },
    currentPlayerId: state.currentPlayerId,
    turnOrder: [...state.turnOrder],
    lastDice: state.lastDice,
    lastPath: [...state.lastPath],
    players,
    properties,
    activeEvent: ev
      ? {
          instanceId: ev.instanceId,
          eventId: ev.eventId,
          category: ev.category,
          title: ev.title,
          subtitle: ev.subtitle,
          dialogue: ev.dialogue,
          sceneRef: ev.sceneRef,
          targetPlayerId: ev.targetPlayerId,
          tileIndex: ev.tileIndex,
          districtId: ev.districtId,
          isSeasonal: ev.isSeasonal,
          checkpoint: ev.checkpoint,
          traffic: ev.traffic,
          choices: showChoices ? ev.choices : null,
        }
      : null,
    prisonTransit: state.prisonTransit,
    traffic: {
      zones: state.traffic.map((z) => {
        const meta = TRAFFIC_ZONE_BY_ID[z.zoneId];
        return {
          zoneId: z.zoneId,
          title: meta?.title ?? z.zoneId,
          message: meta?.message ?? "",
          districtId: meta?.district_id ?? "",
          affectedTileIndices: meta?.affected_tile_indices ?? [],
          intensity: meta?.intensity ?? "MODERATE",
          vehicleQueueCount: meta?.vehicle_queue_count ?? 6,
          untilRound: z.untilRound,
          trappedPlayerIds: [...z.trappedPlayerIds],
          alternativeRouteCost: meta?.alternative_route_cost ?? 0,
        };
      }),
    },
    trades: isPlayer ? state.trades.filter((t) => t.fromId === viewerId || t.toId === viewerId) : [],
    pause: {
      status: state.pause.status,
      requestedBy: state.pause.requestedBy,
      approvals: { ...state.pause.approvals },
      ready: { ...state.pause.ready },
    },
    season: {
      current: state.season.current
        ? { windowIndex: state.season.current.windowIndex, label: state.season.current.label, eventId: state.season.current.eventId }
        : null,
      nextWindowInMs,
      myObligationDue: myDue,
    },
    standings,
    banner: state.banner,
    recentEvents: state.recent,
    result: state.result,
    capabilities: {
      topUpAllowed: state.config.mode === "CAPITALIST" && state.status !== "COMPLETED",
      topUpPacks:
        state.config.mode === "CAPITALIST"
          ? CAPITALIST_TOPUP_PACKS.map((p) => ({ packId: p.pack_id, label: p.label, cash: p.amount }))
          : [],
    },
  };
  return snapshot;
}

/** Lightweight board geometry facts the client may rely on (kept next to the contract for tests). */
export const BOARD_FACTS = {
  tileCount: TILE_COUNT,
  propertyTiles: BOARD_TILES.filter((t) => t.type === "PROPERTY").length,
  properties: Object.keys(PROPERTY_BY_ID).length,
  seasonalSlots: SEASONAL_ROTATION.length,
} as const;
