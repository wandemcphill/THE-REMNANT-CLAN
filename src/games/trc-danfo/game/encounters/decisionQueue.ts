/**
 * TRC Danfo — Unified Single-Modal Contextual Decision Queue & Extended Lagos Encounters
 *
 * Guarantees ONLY ONE major contextual decision occupies the player's attention at a time.
 * Prioritizes safety-critical events (robbery, enforcement, breakdown) ahead of levies,
 * fuel shortages, road closures, passenger offers, and roadside life encounters.
 *
 * Ethics rule: robbery & unusual-passenger cues rely strictly on behaviour, timing,
 * route circumstances, and fictional gameplay signals — NEVER race, ethnicity, gender,
 * or ordinary poverty indicators.
 */

import type { ActiveEncounter } from '../../types';

export type ExtendedEncounterKind =
  | ActiveEncounter['kind']
  | 'police_checkpoint'
  | 'fuel_shortage'
  | 'breakdown'
  | 'flood_closure'
  | 'traffic_incident'
  | 'roadside_seller'
  | 'unusual_passenger';

export interface ContextualDecision {
  id: string;
  kind: ExtendedEncounterKind;
  priority: number; // 100 critical, 80 high, 50 normal, 20 low
  title: string;
  message: string;
  createdAtSec: number;
  expiresAtSec: number;
  options: Array<{
    id: string;
    label: string;
    tone: 'primary' | 'neutral' | 'danger';
  }>;
  /** Optional wrapped legacy ActiveEncounter payload when forwarded to EncounterModal */
  legacyEncounter?: ActiveEncounter;
}

export interface DecisionQueueState {
  active: ContextualDecision | null;
  pending: ContextualDecision[];
  cooldownsByKind: Record<string, number>;
}

const DEFAULT_PRIORITY: Record<ExtendedEncounterKind, number> = {
  robbery: 100,
  enforcement: 95,
  breakdown: 90,
  flood_closure: 82,
  agbero: 80,
  police_checkpoint: 75,
  fuel_shortage: 70,
  traffic_incident: 60,
  unusual_passenger: 55,
  group_offer: 50,
  roadside_seller: 35,
  fuel_station: 25,
  mechanic: 22,
  auto_shop: 20,
  parts_shop: 20,
};

export function createDecisionQueue(): DecisionQueueState {
  return { active: null, pending: [], cooldownsByKind: {} };
}

export function enqueueDecision(
  queue: DecisionQueueState,
  decision: Omit<ContextualDecision, 'priority'> & { priority?: number },
  nowSec: number,
  cooldownSec = 18,
): DecisionQueueState {
  const lastAt = queue.cooldownsByKind[decision.kind];
  if (lastAt !== undefined && nowSec - lastAt < cooldownSec) {
    return queue;
  }
  const item: ContextualDecision = {
    ...decision,
    priority: decision.priority ?? DEFAULT_PRIORITY[decision.kind] ?? 50,
  };

  // Deduplicate active or already-queued identical kind (keep higher priority)
  if (queue.active?.kind === item.kind) return queue;
  const filteredPending = queue.pending.filter(
    (p) => p.kind !== item.kind && p.expiresAtSec > nowSec,
  );

  // If no active decision, immediately promote
  if (!queue.active) {
    return {
      active: item,
      pending: filteredPending,
      cooldownsByKind: { ...queue.cooldownsByKind, [item.kind]: nowSec },
    };
  }

  // Never interrupt an active critical decision (robbery/enforcement/breakdown)
  const shouldPreempt = item.priority >= 90 && queue.active.priority < 70;
  if (shouldPreempt) {
    return {
      active: item,
      pending: [queue.active, ...filteredPending].sort((a, b) => b.priority - a.priority),
      cooldownsByKind: { ...queue.cooldownsByKind, [item.kind]: nowSec },
    };
  }

  return {
    active: queue.active,
    pending: [...filteredPending, item].sort((a, b) => b.priority - a.priority).slice(0, 6),
    cooldownsByKind: { ...queue.cooldownsByKind, [item.kind]: nowSec },
  };
}

export function resolveActiveDecision(
  queue: DecisionQueueState,
  nowSec: number,
): DecisionQueueState {
  const validPending = queue.pending.filter((p) => p.expiresAtSec > nowSec);
  const [next = null, ...rest] = validPending;
  return {
    ...queue,
    active: next,
    pending: rest,
  };
}

export function expireDecisions(
  queue: DecisionQueueState,
  nowSec: number,
): DecisionQueueState {
  const validPending = queue.pending.filter((p) => p.expiresAtSec > nowSec);
  const activeExpired = queue.active !== null && queue.active.expiresAtSec <= nowSec;
  if (!activeExpired && validPending.length === queue.pending.length) return queue;
  if (activeExpired) {
    const [next = null, ...rest] = validPending;
    return { ...queue, active: next, pending: rest };
  }
  return { ...queue, pending: validPending };
}

/** Factory helpers for the additional Lagos roadside encounters (pure & behaviour-based). */
export function buildLagosRoadsideEvent(
  kind:
    | 'police_checkpoint'
    | 'fuel_shortage'
    | 'breakdown'
    | 'flood_closure'
    | 'traffic_incident'
    | 'roadside_seller'
    | 'unusual_passenger',
  locationName: string,
  nowSec: number,
): ContextualDecision {
  const id = `${kind}_${Math.floor(nowSec * 10)}`;
  switch (kind) {
    case 'police_checkpoint':
      return {
        id,
        kind,
        priority: DEFAULT_PRIORITY.police_checkpoint,
        title: `Police Checkpoint — ${locationName}`,
        message: 'Officers request vehicle papers, fire extinguisher, and C-caution triangle check.',
        createdAtSec: nowSec,
        expiresAtSec: nowSec + 45,
        options: [
          { id: 'present_papers', label: 'Present Valid Papers (No Fee)', tone: 'primary' },
          { id: 'quick_inspect', label: 'Full Safety Inspection (-2m)', tone: 'neutral' },
        ],
      };
    case 'fuel_shortage':
      return {
        id,
        kind,
        priority: DEFAULT_PRIORITY.fuel_shortage,
        title: `Fuel Queue / Shortage — ${locationName}`,
        message: 'Long queue at the pumps. Official price is scarce; roadside jerrycan vendors charge a premium.',
        createdAtSec: nowSec,
        expiresAtSec: nowSec + 50,
        options: [
          { id: 'wait_queue', label: 'Wait in Official Queue (-5m)', tone: 'neutral' },
          { id: 'buy_jerrycan', label: 'Buy 10L Emergency Jerrycan', tone: 'primary' },
          { id: 'skip_station', label: 'Keep Driving', tone: 'neutral' },
        ],
      };
    case 'breakdown':
      return {
        id,
        kind,
        priority: DEFAULT_PRIORITY.breakdown,
        title: `Engine Overheating / Breakdown — ${locationName}`,
        message: 'Steam rises near the bonnet. Safely pull over to the right-hand kerb before continuing.',
        createdAtSec: nowSec,
        expiresAtSec: nowSec + 90,
        options: [
          { id: 'use_spare', label: 'Use Spare Part Kit', tone: 'primary' },
          { id: 'call_mechanic', label: 'Call Roadside Mechanic', tone: 'neutral' },
          { id: 'limp_bay', label: 'Limp Slowly to Bay', tone: 'danger' },
        ],
      };
    case 'flood_closure':
      return {
        id,
        kind,
        priority: DEFAULT_PRIORITY.flood_closure,
        title: `Drainage Overflow / Road Closure — ${locationName}`,
        message: 'Heavy rain has flooded the carriageway ahead. Crossing risks stalling and tyre/brake wear.',
        createdAtSec: nowSec,
        expiresAtSec: nowSec + 50,
        options: [
          { id: 'reroute_safe', label: 'Recalculate Dry Detour', tone: 'primary' },
          { id: 'creep_through', label: 'Crawl Through Carefully', tone: 'danger' },
        ],
      };
    case 'traffic_incident':
      return {
        id,
        kind,
        priority: DEFAULT_PRIORITY.traffic_incident,
        title: `Traffic Incident Ahead — ${locationName}`,
        message: 'A stalled commercial truck is blocking the right lane. LASTMA officers are directing merging traffic.',
        createdAtSec: nowSec,
        expiresAtSec: nowSec + 45,
        options: [
          { id: 'merge_left', label: 'Merge Safely & Yield', tone: 'primary' },
          { id: 'reroute_around', label: 'Take Alternative Street', tone: 'neutral' },
        ],
      };
    case 'roadside_seller':
      return {
        id,
        kind,
        priority: DEFAULT_PRIORITY.roadside_seller,
        title: `Roadside Seller — ${locationName}`,
        message: 'Hawker offers chilled sachet water & gala snacks during slow-moving traffic (₦500 boosts cabin mood).',
        createdAtSec: nowSec,
        expiresAtSec: nowSec + 25,
        options: [
          { id: 'buy_refreshments', label: 'Buy Refreshments (₦500)', tone: 'primary' },
          { id: 'wave_thanks', label: 'No Thanks, Keep Moving', tone: 'neutral' },
        ],
      };
    case 'unusual_passenger':
      return {
        id,
        kind,
        priority: DEFAULT_PRIORITY.unusual_passenger,
        title: `Unusual Passenger Request — ${locationName}`,
        message: 'A passenger urgently asks to stop mid-bridge and leaves an unattended parcel behind after hurriedly rushing out.',
        createdAtSec: nowSec,
        expiresAtSec: nowSec + 40,
        options: [
          { id: 'alert_security', label: 'Pull Over & Hand to Terminal Security', tone: 'primary' },
          { id: 'return_stop', label: 'Call Out Before They Leave', tone: 'neutral' },
        ],
      };
  }
}
