/**
 * TRC Danfo — Pure Interactive Boarding, Fare Collection, Ticket Issuance & Crowd Reaction Logic
 *
 * Fully decoupled from Three.js and React DOM so every rule (change math, Naira note tendering,
 * ticket serialization, cabin mood, crowd reactions, and conductor bonuses) is deterministic
 * and unit-tested via `node:test`.
 */

import type { ActivePassenger, ConductorProfile } from '../../types';

export type PassengerMood = 'happy' | 'calm' | 'impatient' | 'annoyed';

export type CrowdSoundKind =
  | 'boarding_chatter'
  | 'cheer'
  | 'grateful'
  | 'banter'
  | 'grumble'
  | 'protest';

export interface WaitingCommuterInfo {
  id: string;
  nodeId: string;
  name: string;
  archetype: ActivePassenger['archetype'];
  gender: 'male' | 'female';
  destinationNodeId: string;
  destinationName: string;
  fareNaira: number;
  tenderedNaira: number;
  patience: number;
  state: 'waiting' | 'hailing' | 'walking_to_door';
  skinTone: string;
  shirtColor: string;
  trouserColor: string;
}

export interface IssuedTicketRecord {
  ticketNumber: string;
  passengerId: string;
  passengerName: string;
  originName: string;
  destinationName: string;
  fareNaira: number;
  tenderedNaira: number;
  changeGivenNaira: number;
  issuedAtTime: string;
}

export interface CrowdReactionEvent {
  id: string;
  speakerName: string;
  text: string;
  sentiment: CrowdSoundKind;
  moodDelta: number;
  timeLabel: string;
}

export interface CabinMoodSummary {
  score: number; // 0 - 100
  label: 'Lively & Happy' | 'Calm Ride' | 'Restless' | 'Wahala Brewing';
  unpaidCount: number;
  unpaidTotalNaira: number;
  paidCount: number;
}

export interface FareCollectionResult {
  ok: boolean;
  reason?: string;
  fareCollectedNaira: number;
  changeGivenNaira: number;
  moodDelta: number;
  ticket: IssuedTicketRecord | null;
  reaction: CrowdReactionEvent;
  updatedPassenger: ActivePassenger;
}

const FEMALE_LAGOS_NAMES = [
  'Iya Basira',
  'Aunty Ngozi',
  'Sisi Sade',
  'Mama Chidinma',
  'Bimpe Adeyemi',
  'Funke Alabi',
  'Amaka Obi',
  'Kemi Bakare',
];

const MALE_LAGOS_NAMES = [
  'Broda Emeka',
  'Oga Femi',
  'Alhaji Sani',
  'Dele Ogunleye',
  'Chukwudi Nnaji',
  'Kayode Balogun',
  'Ibrahim Musa',
  'Tobi Adesina',
];

const ARCHETYPES: ActivePassenger['archetype'][] = [
  'trader',
  'office_worker',
  'commuter',
  'student',
  'artisan',
];

const NAIRA_NOTES = [200, 500, 1000, 2000];

/** Deterministic hash helper so names, notes, and lines are consistent per passenger ID. */
export function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Generate a realistic Lagos commuter name from ID & gender. */
export function getLagosCommuterName(id: string, gender: 'male' | 'female'): string {
  const hash = stableHash(id);
  const pool = gender === 'female' ? FEMALE_LAGOS_NAMES : MALE_LAGOS_NAMES;
  return pool[hash % pool.length];
}

/** Deterministic commuter archetype for flavour and tip/mood behaviour. */
export function getLagosCommuterArchetype(id: string): ActivePassenger['archetype'] {
  return ARCHETYPES[stableHash(id + '_arch') % ARCHETYPES.length];
}

/**
 * Determine which Nigerian Naira note a commuter hands the conductor.
 * ~35% hand exact change; the rest hand the next higher Naira denomination (₦500, ₦1,000, or ₦2,000).
 */
export function calculateTenderedDenomination(fareNaira: number, seedKey: string): number {
  const cleanFare = Math.max(100, Math.round(fareNaira / 50) * 50);
  const h = stableHash(seedKey + '_note') % 100;
  if (h < 35) return cleanFare;

  const higherNotes = NAIRA_NOTES.filter((n) => n >= cleanFare);
  if (higherNotes.length === 0) {
    return Math.ceil(cleanFare / 500) * 500;
  }
  if (h < 78 || higherNotes.length === 1) {
    return higherNotes[0];
  }
  return higherNotes[Math.min(1, higherNotes.length - 1)];
}

/** Format a realistic Lagos commercial transit ticket serial number. */
export function formatTicketSerial(sequenceNumber: number, destinationCode: string): string {
  const prefix = destinationCode
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 3)
    .toUpperCase()
    .padEnd(3, 'L');
  const padded = String(Math.max(1, sequenceNumber)).padStart(4, '0');
  return `LAG-${prefix}-${padded}`;
}

/**
 * Resolve an interactive conductor fare collection action for a single seated passenger.
 *
 * Modes:
 * - `'issue_exact'`: Give exact change due (`tendered - fare`) and issue stamped ticket.
 * - `'ask_small_money'`: Authentic Lagos "Enter with your change!" request — either passenger digs
 *    out exact change (happy/banter) or gets slightly annoyed if they genuinely only have a big note.
 * - `'short_change'`: Try holding back ₦100 of change — triggers immediate Lagos crowd protest & mood penalty.
 */
export function evaluateFareCollectionAction(params: {
  passenger: ActivePassenger;
  mode: 'issue_exact' | 'ask_small_money' | 'short_change';
  originName: string;
  timeLabel: string;
  ticketSequence: number;
  conductor: ConductorProfile | null;
  /** Today's cash in the purse. Change is paid from this, never from banked savings. */
  purseNaira?: number;
}): FareCollectionResult {
  const { passenger, mode, originName, timeLabel, ticketSequence, conductor, purseNaira } = params;
  const tendered = passenger.tenderedNaira ?? passenger.fareNaira;
  const exactChangeDue = Math.max(0, tendered - passenger.fareNaira);
  const reactionId = `rx_${passenger.id}_${ticketSequence}_${mode}`;

  if (passenger.farePaid) {
    return {
      ok: false,
      reason: 'Ticket already issued for this passenger.',
      fareCollectedNaira: 0,
      changeGivenNaira: 0,
      moodDelta: 0,
      ticket: null,
      reaction: {
        id: reactionId,
        speakerName: passenger.name,
        text: '"Conductor, I don pay you already o! See my ticket!"',
        sentiment: 'banter',
        moodDelta: 0,
        timeLabel,
      },
      updatedPassenger: passenger,
    };
  }

  if (mode === 'ask_small_money') {
    const diplomaticBoost = conductor ? Math.round(conductor.negotiationSkill * 25) : 0;
    const roll = (stableHash(passenger.id + '_chg') % 100) - diplomaticBoost;
    if (exactChangeDue === 0 || roll < 52) {
      const ticket: IssuedTicketRecord = {
        ticketNumber: formatTicketSerial(ticketSequence, passenger.destinationName),
        passengerId: passenger.id,
        passengerName: passenger.name,
        originName,
        destinationName: passenger.destinationName,
        fareNaira: passenger.fareNaira,
        tenderedNaira: passenger.fareNaira,
        changeGivenNaira: 0,
        issuedAtTime: timeLabel,
      };
      return {
        ok: true,
        fareCollectedNaira: passenger.fareNaira,
        changeGivenNaira: 0,
        moodDelta: 4,
        ticket,
        reaction: {
          id: reactionId,
          speakerName: passenger.name,
          text: '"Ah, wait — I see exact change inside my bag! Take your money."',
          sentiment: 'banter',
          moodDelta: 4,
          timeLabel,
        },
        updatedPassenger: {
          ...passenger,
          farePaid: true,
          tenderedNaira: passenger.fareNaira,
          ticketNumber: ticket.ticketNumber,
          mood: 'calm',
        },
      };
    }

    // Commuter genuinely only has the big note -> grumble reaction, stays unpaid for exact change
    return {
      ok: false,
      reason: `${passenger.name} only has ₦${tendered.toLocaleString()} — issue ticket with ₦${exactChangeDue.toLocaleString()} change.`,
      fareCollectedNaira: 0,
      changeGivenNaira: 0,
      moodDelta: -7,
      ticket: null,
      reaction: {
        id: reactionId,
        speakerName: passenger.name,
        text: `"Haba conductor! Where I wan see small money this morning? Collect ₦${tendered.toLocaleString()} give me my ₦${exactChangeDue.toLocaleString()} balance!"`,
        sentiment: 'grumble',
        moodDelta: -7,
        timeLabel,
      },
      updatedPassenger: {
        ...passenger,
        patience: Math.max(20, passenger.patience - 14),
        mood: 'impatient',
      },
    };
  }

  if (mode === 'short_change' && exactChangeDue >= 100) {
    const heldBack = Math.min(100, exactChangeDue);
    const changeToGive = exactChangeDue - heldBack;
    if (typeof purseNaira === 'number' && purseNaira < changeToGive) {
      return {
        ok: false,
        reason: `Today's cash (₦${Math.max(0, Math.round(purseNaira)).toLocaleString()}) cannot make ₦${changeToGive.toLocaleString()} change. Ask for small money.`,
        fareCollectedNaira: 0,
        changeGivenNaira: 0,
        moodDelta: 0,
        ticket: null,
        reaction: {
          id: reactionId,
          speakerName: conductor?.nickname || 'Conductor',
          text: '"I no get small money for this change. Bring exact fare."',
          sentiment: 'grumble',
          moodDelta: 0,
          timeLabel,
        },
        updatedPassenger: passenger,
      };
    }
    const ticket: IssuedTicketRecord = {
      ticketNumber: formatTicketSerial(ticketSequence, passenger.destinationName),
      passengerId: passenger.id,
      passengerName: passenger.name,
      originName,
      destinationName: passenger.destinationName,
      fareNaira: passenger.fareNaira + heldBack,
      tenderedNaira: tendered,
      changeGivenNaira: exactChangeDue - heldBack,
      issuedAtTime: timeLabel,
    };
    return {
      ok: true,
      fareCollectedNaira: passenger.fareNaira + heldBack,
      changeGivenNaira: exactChangeDue - heldBack,
      moodDelta: -18,
      ticket,
      reaction: {
        id: reactionId,
        speakerName: `${passenger.name} & Cabin`,
        text: `"Oga, my change no complete! You short me ₦${heldBack} — whole bus dey watch you o!"`,
        sentiment: 'protest',
        moodDelta: -18,
        timeLabel,
      },
      updatedPassenger: {
        ...passenger,
        farePaid: true,
        ticketNumber: ticket.ticketNumber,
        patience: Math.max(10, passenger.patience - 30),
        mood: 'annoyed',
      },
    };
  }

  if (typeof purseNaira === 'number' && purseNaira < exactChangeDue) {
    return {
      ok: false,
      reason: `Today's cash (₦${Math.max(0, Math.round(purseNaira)).toLocaleString()}) cannot make ₦${exactChangeDue.toLocaleString()} change. Ask for small money.`,
      fareCollectedNaira: 0,
      changeGivenNaira: 0,
      moodDelta: 0,
      ticket: null,
      reaction: {
        id: reactionId,
        speakerName: conductor?.nickname || 'Conductor',
        text: '"Hold on — I no get your change in today’s purse. Bring small money."',
        sentiment: 'grumble',
        moodDelta: 0,
        timeLabel,
      },
      updatedPassenger: passenger,
    };
  }

  // Standard clean ticket issuance with exact change
  const ticket: IssuedTicketRecord = {
    ticketNumber: formatTicketSerial(ticketSequence, passenger.destinationName),
    passengerId: passenger.id,
    passengerName: passenger.name,
    originName,
    destinationName: passenger.destinationName,
    fareNaira: passenger.fareNaira,
    tenderedNaira: tendered,
    changeGivenNaira: exactChangeDue,
    issuedAtTime: timeLabel,
  };

  const gratefulLines =
    exactChangeDue > 0
      ? [
          `"Correct conductor! Complete ₦${exactChangeDue.toLocaleString()} change, no delay."`,
          `"Thank you jare! Na better bus be this — ticket sharp-sharp!"`,
          `"God bless you my brother, exact balance complete!"`,
        ]
      : [
          `"Sharp! Ticket received — carry us reach ${passenger.destinationName} well!"`,
          `"Clean service! Take exact ₦${passenger.fareNaira.toLocaleString()}, no change wahala."`,
          `"Well done o! Smooth riding today."`,
        ];

  const line = gratefulLines[stableHash(passenger.id + ticket.ticketNumber) % gratefulLines.length];

  return {
    ok: true,
    fareCollectedNaira: passenger.fareNaira,
    changeGivenNaira: exactChangeDue,
    moodDelta: 6,
    ticket,
    reaction: {
      id: reactionId,
      speakerName: passenger.name,
      text: line,
      sentiment: exactChangeDue > 0 ? 'cheer' : 'grateful',
      moodDelta: 6,
      timeLabel,
    },
    updatedPassenger: {
      ...passenger,
      farePaid: true,
      ticketNumber: ticket.ticketNumber,
      patience: Math.min(100, passenger.patience + 10),
      mood: 'happy',
    },
  };
}

/** A drop-off pays a tip and counts a trip only when the vehicle is at that passenger's stop. */
export function dropoffCompletesTrip(params: {
  x: number;
  z: number;
  destinationX: number;
  destinationZ: number;
  radiusM?: number;
}): boolean {
  const radius = params.radiusM ?? 16;
  return Math.hypot(params.x - params.destinationX, params.z - params.destinationZ) <= radius;
}

/** Seated passengers and people already walking to the door both occupy a seat. */
export function remainingSeats(capacity: number, seated: number, walkingToDoor: number): number {
  return Math.max(0, capacity - seated - Math.max(0, walkingToDoor));
}

/** Paid passengers may leave at their stop. Unpaid passengers stay seated. */
export function passengersReadyToAlight<T extends { destinationNodeId: string; farePaid: boolean }>(
  passengers: T[],
  stopId: string,
): T[] {
  return passengers.filter((passenger) => passenger.destinationNodeId === stopId && passenger.farePaid);
}

/** Build a conductor route callout + crowd murmur reaction when hailing commuters at a bus stop. */
export function buildRouteCalloutReaction(params: {
  stopName: string;
  destinationPreview: string;
  conductor: ConductorProfile | null;
  waitingCount: number;
  timeLabel: string;
}): { conductorLine: string; reaction: CrowdReactionEvent } {
  const { stopName, destinationPreview, conductor, waitingCount, timeLabel } = params;
  const caller = conductor ? conductor.nickname : 'Driver';
  const conductorLine = conductor
    ? `${conductor.nickname}: "${stopName}! ${destinationPreview}! Enter with your change, express moving now!"`
    : `You: "${destinationPreview} straight! Quick boarding, enter with your change!"`;

  const reactionText =
    waitingCount > 0
      ? `"Wait for me! I dey go ${destinationPreview}!" (${waitingCount} commuter${waitingCount === 1 ? '' : 's'} hurrying over)`
      : `"E be like passengers dey walk come ${stopName} shelter now..."`;

  return {
    conductorLine,
    reaction: {
      id: `call_${Date.now().toString(36)}_${waitingCount}`,
      speakerName: waitingCount > 0 ? 'Bus Stop Crowd' : caller,
      text: reactionText,
      sentiment: waitingCount > 0 ? 'boarding_chatter' : 'banter',
      moodDelta: waitingCount > 0 ? 4 : 0,
      timeLabel,
    },
  };
}

/** Build a crowd reaction when passengers alight at their destination stop. */
export function buildDropoffCrowdReaction(params: {
  alightedCount: number;
  stopName: string;
  cabinMoodScore: number;
  tipNaira: number;
  timeLabel: string;
}): CrowdReactionEvent {
  const { alightedCount, stopName, cabinMoodScore, tipNaira, timeLabel } = params;
  const happy = cabinMoodScore >= 65;
  return {
    id: `drop_${Date.now().toString(36)}_${alightedCount}`,
    speakerName: alightedCount > 1 ? `${alightedCount} Passengers` : 'Passenger',
    text: happy
      ? `"Owa o! Safe drop at ${stopName} — keep the ₦${tipNaira.toLocaleString()} tip, well done!"`
      : `"Owa! Drop me here at ${stopName}, abeg drive jeje next time."`,
    sentiment: happy ? 'cheer' : 'grumble',
    moodDelta: happy ? 5 : -2,
    timeLabel,
  };
}

/** Summarize current cabin mood, unpaid fares, and ticketed count. */
export function computeCabinMoodSummary(
  passengers: ActivePassenger[],
  baseMoodScore: number,
): CabinMoodSummary {
  const clamped = Math.max(0, Math.min(100, Math.round(baseMoodScore)));
  let unpaidCount = 0;
  let unpaidTotalNaira = 0;
  let paidCount = 0;

  for (const p of passengers) {
    if (p.farePaid) {
      paidCount += 1;
    } else {
      unpaidCount += 1;
      unpaidTotalNaira += p.fareNaira;
    }
  }

  const label: CabinMoodSummary['label'] =
    clamped >= 78
      ? 'Lively & Happy'
      : clamped >= 52
        ? 'Calm Ride'
        : clamped >= 30
          ? 'Restless'
          : 'Wahala Brewing';

  return {
    score: clamped,
    label,
    unpaidCount,
    unpaidTotalNaira,
    paidCount,
  };
}

export interface PartialGroupPickupResult {
  ok: boolean;
  acceptedCount: number;
  isFullCharter: boolean;
  totalFareNaira: number;
  perPassengerFareNaira: number;
  reason?: string;
}

/**
 * Allows accepting ANY number of passengers from `1` up to `min(groupSize, freeSeats)`.
 * Full-group acceptance earns the offered charter fare (including any bonus); partial
 * acceptance pro-rates standard route fare per passenger so partial seats stay useful
 * without letting players split-harvest bonus offers.
 */
export function evaluatePartialGroupPickup(params: {
  requestedSeats: number;
  groupSize: number;
  freeSeats: number;
  offeredTotalFareNaira: number;
  standardFareNaira: number;
}): PartialGroupPickupResult {
  const { requestedSeats, groupSize, freeSeats, offeredTotalFareNaira, standardFareNaira } = params;
  const maxAllowed = Math.min(groupSize, freeSeats);
  if (freeSeats <= 0) {
    return {
      ok: false,
      acceptedCount: 0,
      isFullCharter: false,
      totalFareNaira: 0,
      perPassengerFareNaira: 0,
      reason: 'No free seats available.',
    };
  }
  if (requestedSeats < 1 || requestedSeats > maxAllowed) {
    return {
      ok: false,
      acceptedCount: 0,
      isFullCharter: false,
      totalFareNaira: 0,
      perPassengerFareNaira: 0,
      reason: `Choose between 1 and ${maxAllowed} passengers.`,
    };
  }
  const isFullCharter = requestedSeats === groupSize;
  const perHeadStandard = Math.max(100, Math.round(standardFareNaira / Math.max(1, groupSize)));
  const totalFareNaira = isFullCharter ? offeredTotalFareNaira : perHeadStandard * requestedSeats;
  return {
    ok: true,
    acceptedCount: requestedSeats,
    isFullCharter,
    totalFareNaira,
    perPassengerFareNaira: Math.round(totalFareNaira / requestedSeats),
  };
}

export interface DestinationItineraryStop {
  destinationNodeId: string;
  destinationName: string;
  passengerCount: number;
  paidCount: number;
  unpaidCount: number;
  totalFareNaira: number;
}

/** Groups onboard passengers by destination stop for multi-destination trip planning. */
export function buildMultiDestinationItinerary(
  passengers: readonly ActivePassenger[],
): DestinationItineraryStop[] {
  const map = new Map<string, DestinationItineraryStop>();
  for (const p of passengers) {
    let entry = map.get(p.destinationNodeId);
    if (!entry) {
      entry = {
        destinationNodeId: p.destinationNodeId,
        destinationName: p.destinationName,
        passengerCount: 0,
        paidCount: 0,
        unpaidCount: 0,
        totalFareNaira: 0,
      };
      map.set(p.destinationNodeId, entry);
    }
    entry.passengerCount += 1;
    entry.totalFareNaira += p.fareNaira;
    if (p.farePaid) entry.paidCount += 1;
    else entry.unpaidCount += 1;
  }
  return [...map.values()].sort((a, b) => b.passengerCount - a.passengerCount);
}
