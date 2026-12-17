/**
 * Bookable & Customisable Competition Rooms, Private Rooms,
 * Public Room Directory ("FIND A WHOT ROOM"), and Spectator Discovery ("WATCH LIVE WHOT GAMES").
 */

import type { CardThemeId } from '@/lib/games/whot/cards/catalogue';
import {
  PRIZE_PRESETS,
  calculatePrizePool,
  validatePrizeFormula,
  type PrizeDistributionFormula,
  type PrizePoolBreakdown,
} from '@/lib/games/whot/marketplace/finance';
import type { ITRCWalletService } from '@/lib/games/whot/marketplace/demoWallet';

export type RoomVisibility = 'public' | 'invite_only';
export type RoomType =
  | 'friendly'
  | 'private_invitation'
  | 'public_competition'
  | 'scheduled_competition'
  | 'tournament';

export type CompetitionStatus =
  | 'draft'
  | 'published'
  | 'registration_open'
  | 'registration_closed'
  | 'ready_to_start'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type TableThemeId = 'obsidian_gold' | 'lagos_emerald' | 'royal_mahogany' | 'heritage_indigo';
export type LoungeThemeId = 'victoria_island_lounge' | 'eko_penthouse' | 'abuja_diplomatic' | 'enugu_heritage';

export interface RoomParticipantRecord {
  userId: string;
  displayName: string;
  avatarId: string;
  seatIndex: number;
  ready: boolean;
  buyInConfirmed: boolean;
  joinedAtUtc: string;
  cardCount?: number;
  publicScore?: number;
}

export interface WhotCompetitionRoom {
  roomId: string;
  invitationCode: string;
  competitionName: string;
  roomName: string;
  description: string;
  bannerStyle: 'royal_gold' | 'coral_flame' | 'emerald_lounge' | 'heritage_weave';
  hostUserId: string;
  hostDisplayName: string;
  hostAvatarId: string;
  visibility: RoomVisibility;
  roomType: RoomType;
  /** Stored internally only; never returned by public room directory queries! */
  passcodeHash?: string;
  isPaid: boolean;
  buyInAmount: number;
  prizeFormula: PrizeDistributionFormula;
  lockedFinancialTerms: boolean;
  minParticipants: number;
  maxParticipants: number; // 2..6 (or up to 32 for tournaments)
  autoStartWhenFull: boolean;
  rulesetId: string;
  rulesetName: string;
  rulesetVersion: string;
  isCustomRuleset: boolean;
  cardTheme: CardThemeId;
  tableTheme: TableThemeId;
  loungeTheme: LoungeThemeId;
  matchFormat: 'single_round' | 'best_of_3' | 'points_series';
  durationMinutes: number;
  scheduledStartUtc?: string;
  registrationClosesUtc?: string;
  spectatorsAllowed: boolean;
  allowReplacementBetweenRounds: boolean;
  status: CompetitionStatus;
  participants: RoomParticipantRecord[];
  waitingListCount: number;
  spectatorCount: number;
  currentRound: number;
  liveBroadcastAvailable: boolean;
  cancellationPolicy: string;
}

/** Public listing view strictly stripping passcodes and invite-only secrets. */
export type PublicRoomListing = Omit<WhotCompetitionRoom, 'passcodeHash'> & {
  expectedPrizeBreakdown: PrizePoolBreakdown;
  availableSeats: number;
};

export interface RoomSearchFilters {
  query?: string;
  entryType?: 'all' | 'free' | 'paid';
  exactBuyIn?: number | null;
  minBuyIn?: number | null;
  maxBuyIn?: number | null;
  playerCount?: number | null;
  roomType?: RoomType | 'all';
  status?: CompetitionStatus | 'almost_full' | 'waiting' | 'all';
  spectatorsAllowedOnly?: boolean;
  rulesetFilter?: 'all' | 'classic' | 'custom';
  cardTheme?: CardThemeId | 'all';
  availableSeatsOnly?: boolean;
  spectatorDirectoryMode?: boolean;
}

export function toPublicRoomListing(room: WhotCompetitionRoom): PublicRoomListing {
  const { passcodeHash: _stripped, ...safe } = room;
  const expectedPrizeBreakdown = calculatePrizePool({
    buyInPerPlayer: room.isPaid ? room.buyInAmount : 0,
    participantCount: Math.max(room.maxParticipants, 2),
    formula: room.prizeFormula,
  });
  return {
    ...safe,
    expectedPrizeBreakdown,
    availableSeats: Math.max(0, room.maxParticipants - room.participants.length),
  };
}

export function createCompetitionRoom(input: {
  roomId: string;
  competitionName: string;
  roomName: string;
  description: string;
  hostUserId: string;
  hostDisplayName: string;
  hostAvatarId: string;
  visibility: RoomVisibility;
  roomType: RoomType;
  passcode?: string;
  isPaid: boolean;
  buyInAmount: number;
  prizeFormula: PrizeDistributionFormula;
  minParticipants: number;
  maxParticipants: number;
  autoStartWhenFull: boolean;
  rulesetId: string;
  rulesetName: string;
  rulesetVersion: string;
  isCustomRuleset: boolean;
  cardTheme: CardThemeId;
  tableTheme: TableThemeId;
  loungeTheme: LoungeThemeId;
  matchFormat: 'single_round' | 'best_of_3' | 'points_series';
  durationMinutes: number;
  scheduledStartUtc?: string;
  registrationClosesUtc?: string;
  spectatorsAllowed: boolean;
  allowReplacementBetweenRounds: boolean;
  bannerStyle?: WhotCompetitionRoom['bannerStyle'];
}): { ok: boolean; error?: string; room?: WhotCompetitionRoom } {
  if (!input.competitionName.trim() || !input.roomName.trim()) {
    return { ok: false, error: 'Competition name and room name are required.' };
  }
  if (input.maxParticipants < 2 || input.maxParticipants > 32) {
    return { ok: false, error: 'Maximum participants must be between 2 and 32.' };
  }
  if (input.minParticipants < 2 || input.minParticipants > input.maxParticipants) {
    return { ok: false, error: 'Minimum participants must be between 2 and maximum participants.' };
  }
  if (input.isPaid) {
    if (!Number.isInteger(input.buyInAmount) || input.buyInAmount < 50) {
      return { ok: false, error: 'Paid competitions require a minimum buy-in of 50 TRC Coin.' };
    }
    const formulaCheck = validatePrizeFormula(input.prizeFormula, input.maxParticipants);
    if (!formulaCheck.valid) {
      return { ok: false, error: formulaCheck.errors.join(' ') };
    }
  }

  const room: WhotCompetitionRoom = {
    roomId: input.roomId,
    invitationCode: `TRC-${input.roomId.slice(-6).toUpperCase()}`,
    competitionName: input.competitionName.trim(),
    roomName: input.roomName.trim(),
    description: input.description.trim() || 'TRC WHOT ARENA competition room.',
    bannerStyle: input.bannerStyle ?? 'royal_gold',
    hostUserId: input.hostUserId,
    hostDisplayName: input.hostDisplayName,
    hostAvatarId: input.hostAvatarId,
    visibility: input.visibility,
    roomType: input.roomType,
    passcodeHash: input.passcode ? `demo_pass_${input.passcode}` : undefined,
    isPaid: input.isPaid,
    buyInAmount: input.isPaid ? input.buyInAmount : 0,
    prizeFormula: input.prizeFormula,
    lockedFinancialTerms: false,
    minParticipants: input.minParticipants,
    maxParticipants: input.maxParticipants,
    autoStartWhenFull: input.autoStartWhenFull,
    rulesetId: input.rulesetId,
    rulesetName: input.rulesetName,
    rulesetVersion: input.rulesetVersion,
    isCustomRuleset: input.isCustomRuleset,
    cardTheme: input.cardTheme,
    tableTheme: input.tableTheme,
    loungeTheme: input.loungeTheme,
    matchFormat: input.matchFormat,
    durationMinutes: input.durationMinutes,
    scheduledStartUtc: input.scheduledStartUtc,
    registrationClosesUtc: input.registrationClosesUtc,
    spectatorsAllowed: input.spectatorsAllowed,
    allowReplacementBetweenRounds: input.allowReplacementBetweenRounds,
    status: 'registration_open',
    participants: [
      {
        userId: input.hostUserId,
        displayName: input.hostDisplayName,
        avatarId: input.hostAvatarId,
        seatIndex: 0,
        ready: true,
        buyInConfirmed: true,
        joinedAtUtc: new Date().toISOString(),
      },
    ],
    waitingListCount: 0,
    spectatorCount: 0,
    currentRound: 1,
    liveBroadcastAvailable: input.spectatorsAllowed,
    cancellationPolicy:
      'Full 100% refund of reserved TRC Coin buy-ins if cancelled prior to match start or if minimum participants are not met.',
  };

  return { ok: true, room };
}

export function closeRoomRegistration(room: WhotCompetitionRoom): WhotCompetitionRoom {
  return {
    ...room,
    status: room.participants.length >= room.minParticipants ? 'ready_to_start' : 'registration_closed',
    lockedFinancialTerms: true,
  };
}

export function updateRoomFinancialTerms(
  room: WhotCompetitionRoom,
  updates: { buyInAmount?: number; prizeFormula?: PrizeDistributionFormula; rulesetId?: string }
): { ok: boolean; error?: string; room: WhotCompetitionRoom } {
  const hasOtherParticipants = room.participants.length > 1;
  if (room.lockedFinancialTerms || (room.isPaid && hasOtherParticipants)) {
    return {
      ok: false,
      error: 'Published financial terms, buy-in, and ruleset are locked once paid participants have joined or registration has closed.',
      room,
    };
  }
  return {
    ok: true,
    room: {
      ...room,
      buyInAmount: updates.buyInAmount ?? room.buyInAmount,
      prizeFormula: updates.prizeFormula ?? room.prizeFormula,
      rulesetId: updates.rulesetId ?? room.rulesetId,
    },
  };
}

export function cancelCompetitionBeforeStart(
  room: WhotCompetitionRoom,
  wallet?: ITRCWalletService
): { ok: boolean; error?: string; room: WhotCompetitionRoom; refundedCount: number; totalRefunded: number } {
  if (room.status === 'in_progress' || room.status === 'completed') {
    return {
      ok: false,
      error: 'Cannot cancel a competition that has already started or completed.',
      room,
      refundedCount: 0,
      totalRefunded: 0,
    };
  }
  let refundedCount = 0;
  let totalRefunded = 0;
  if (room.isPaid && wallet) {
    const res = wallet.refundMatchReservations(room.roomId, 'competition_cancelled_before_start');
    refundedCount = res.refundedCount;
    totalRefunded = res.totalRefunded;
  }
  return {
    ok: true,
    room: { ...room, status: 'cancelled' },
    refundedCount,
    totalRefunded,
  };
}

export function searchPublicRooms(
  rooms: readonly WhotCompetitionRoom[],
  filters: RoomSearchFilters
): PublicRoomListing[] {
  return rooms
    .filter((room) => {
      // Never leak invite-only private rooms in public discovery
      if (room.visibility === 'invite_only') return false;
      if (room.status === 'draft' || room.status === 'cancelled') return false;

      if (filters.spectatorDirectoryMode && !room.spectatorsAllowed) return false;
      if (filters.spectatorsAllowedOnly && !room.spectatorsAllowed) return false;

      if (filters.entryType === 'free' && room.isPaid) return false;
      if (filters.entryType === 'paid' && !room.isPaid) return false;

      if (filters.exactBuyIn !== undefined && filters.exactBuyIn !== null) {
        if (room.buyInAmount !== filters.exactBuyIn) return false;
      }
      if (filters.minBuyIn !== undefined && filters.minBuyIn !== null) {
        if (room.buyInAmount < filters.minBuyIn) return false;
      }
      if (filters.maxBuyIn !== undefined && filters.maxBuyIn !== null) {
        if (room.buyInAmount > filters.maxBuyIn) return false;
      }

      if (filters.playerCount && room.maxParticipants !== filters.playerCount) return false;
      if (filters.roomType && filters.roomType !== 'all' && room.roomType !== filters.roomType) return false;
      if (filters.cardTheme && filters.cardTheme !== 'all' && room.cardTheme !== filters.cardTheme) return false;
      if (filters.rulesetFilter === 'classic' && room.isCustomRuleset) return false;
      if (filters.rulesetFilter === 'custom' && !room.isCustomRuleset) return false;

      if (filters.availableSeatsOnly && room.participants.length >= room.maxParticipants) return false;

      if (filters.status && filters.status !== 'all') {
        if (filters.status === 'almost_full') {
          const left = room.maxParticipants - room.participants.length;
          if (left <= 0 || left > 1) return false;
        } else if (filters.status === 'waiting') {
          if (room.status !== 'registration_open' && room.status !== 'published') return false;
        } else if (room.status !== filters.status) {
          return false;
        }
      }

      if (filters.query && filters.query.trim()) {
        const q = filters.query.trim().toLowerCase();
        const hay = `${room.competitionName} ${room.roomName} ${room.hostDisplayName} ${room.rulesetName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    })
    .map(toPublicRoomListing);
}

export function formatUtcToLocalDisplay(utcIso?: string): string {
  if (!utcIso) return 'Instant Start';
  try {
    const d = new Date(utcIso);
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(d);
  } catch {
    return utcIso;
  }
}

/**
 * Deterministic local demonstration room directory fixtures (clearly labelled local demo).
 */
export function createDemoCompetitionRooms(): WhotCompetitionRoom[] {
  return [
    {
      roomId: 'demo_room_lagos_1000',
      invitationCode: 'TRC-LAG100',
      competitionName: 'Victoria Island 1,000 Coin Showdown',
      roomName: 'VI Gold Table #1',
      description: '4-player TRC WHOT Standard stakes match. Top 2 share the net prize pool (80/20).',
      bannerStyle: 'royal_gold',
      hostUserId: 'demo_host_tunde',
      hostDisplayName: 'Tunde Balogun',
      hostAvatarId: 'yoruba_male_adewale',
      visibility: 'public',
      roomType: 'public_competition',
      isPaid: true,
      buyInAmount: 1000,
      prizeFormula: PRIZE_PRESETS.top_two_80_20,
      lockedFinancialTerms: false,
      minParticipants: 4,
      maxParticipants: 4,
      autoStartWhenFull: true,
      rulesetId: 'TRC_WHOT_STANDARD_V1',
      rulesetName: 'TRC WHOT Standard',
      rulesetVersion: '1.0.0',
      isCustomRuleset: false,
      cardTheme: 'classic_nigerian',
      tableTheme: 'obsidian_gold',
      loungeTheme: 'victoria_island_lounge',
      matchFormat: 'single_round',
      durationMinutes: 20,
      spectatorsAllowed: true,
      allowReplacementBetweenRounds: true,
      status: 'registration_open',
      participants: [
        { userId: 'demo_host_tunde', displayName: 'Tunde Balogun', avatarId: 'yoruba_male_adewale', seatIndex: 0, ready: true, buyInConfirmed: true, joinedAtUtc: '2026-12-16T18:00:00.000Z', cardCount: 6, publicScore: 0 },
        { userId: 'demo_p2_amaka', displayName: 'Amaka Okafor', avatarId: 'igbo_female_ngozi', seatIndex: 1, ready: true, buyInConfirmed: true, joinedAtUtc: '2026-12-16T18:02:00.000Z', cardCount: 6, publicScore: 0 },
        { userId: 'demo_p3_sadiq', displayName: 'Sadiq Musa', avatarId: 'hausa_male_ibrahim', seatIndex: 2, ready: true, buyInConfirmed: true, joinedAtUtc: '2026-12-16T18:05:00.000Z', cardCount: 6, publicScore: 0 },
      ],
      waitingListCount: 2,
      spectatorCount: 19,
      currentRound: 1,
      liveBroadcastAvailable: true,
      cancellationPolicy: 'Full 100% refund of reserved buy-in if cancelled before start.',
    },
    {
      roomId: 'demo_room_live_highroller',
      invitationCode: 'TRC-HR5000',
      competitionName: 'Eko High-Stakes 5,000 Coin Arena',
      roomName: 'Eko Penthouse Royal Table',
      description: 'Live 4-player 5,000 TRC Coin championship match. Spectators welcome with Next-Round queue.',
      bannerStyle: 'coral_flame',
      hostUserId: 'demo_host_zainab',
      hostDisplayName: 'Zainab Bello',
      hostAvatarId: 'hausa_female_amina',
      visibility: 'public',
      roomType: 'public_competition',
      isPaid: true,
      buyInAmount: 5000,
      prizeFormula: PRIZE_PRESETS.top_three_70_20_10,
      lockedFinancialTerms: true,
      minParticipants: 4,
      maxParticipants: 4,
      autoStartWhenFull: true,
      rulesetId: 'TRC_WHOT_STANDARD_V1',
      rulesetName: 'TRC WHOT Standard',
      rulesetVersion: '1.0.0',
      isCustomRuleset: false,
      cardTheme: 'trc_royal',
      tableTheme: 'obsidian_gold',
      loungeTheme: 'eko_penthouse',
      matchFormat: 'best_of_3',
      durationMinutes: 30,
      spectatorsAllowed: true,
      allowReplacementBetweenRounds: true,
      status: 'in_progress',
      participants: [
        { userId: 'demo_host_zainab', displayName: 'Zainab Bello', avatarId: 'hausa_female_amina', seatIndex: 0, ready: true, buyInConfirmed: true, joinedAtUtc: '2026-12-16T17:30:00.000Z', cardCount: 3, publicScore: 14 },
        { userId: 'demo_p2_chidi', displayName: 'Chidi Eze', avatarId: 'modern_male_young', seatIndex: 1, ready: true, buyInConfirmed: true, joinedAtUtc: '2026-12-16T17:31:00.000Z', cardCount: 5, publicScore: 28 },
        { userId: 'demo_p3_folake', displayName: 'Chief Folake', avatarId: 'modern_female_mature', seatIndex: 2, ready: true, buyInConfirmed: true, joinedAtUtc: '2026-12-16T17:32:00.000Z', cardCount: 2, publicScore: 9 },
        { userId: 'demo_p4_emeka', displayName: 'Emeka Nwosu', avatarId: 'igbo_male_emeka', seatIndex: 3, ready: true, buyInConfirmed: true, joinedAtUtc: '2026-12-16T17:34:00.000Z', cardCount: 4, publicScore: 21 },
      ],
      waitingListCount: 3,
      spectatorCount: 64,
      currentRound: 2,
      liveBroadcastAvailable: true,
      cancellationPolicy: 'Locked once in progress; disputes handled by authoritative TRC backend.',
    },
    {
      roomId: 'demo_room_free_friendly',
      invitationCode: 'TRC-FR2026',
      competitionName: 'Surulere Evening Friendly Lounge',
      roomName: 'Classic 6-Seat Hangout',
      description: 'Open free-to-play 6-player traditional Nigerian Whot table. Great for warmups and spectators.',
      bannerStyle: 'emerald_lounge',
      hostUserId: 'demo_host_adaora',
      hostDisplayName: 'Adaora Obi',
      hostAvatarId: 'modern_female_young',
      visibility: 'public',
      roomType: 'friendly',
      isPaid: false,
      buyInAmount: 0,
      prizeFormula: PRIZE_PRESETS.winner_takes_all,
      lockedFinancialTerms: false,
      minParticipants: 2,
      maxParticipants: 6,
      autoStartWhenFull: false,
      rulesetId: 'CLASSIC_WHOT_V1',
      rulesetName: 'Classic Household Whot',
      rulesetVersion: '1.0.0',
      isCustomRuleset: false,
      cardTheme: 'classic_nigerian',
      tableTheme: 'lagos_emerald',
      loungeTheme: 'victoria_island_lounge',
      matchFormat: 'single_round',
      durationMinutes: 25,
      spectatorsAllowed: true,
      allowReplacementBetweenRounds: true,
      status: 'in_progress',
      participants: [
        { userId: 'demo_host_adaora', displayName: 'Adaora Obi', avatarId: 'modern_female_young', seatIndex: 0, ready: true, buyInConfirmed: true, joinedAtUtc: '2026-12-16T17:50:00.000Z', cardCount: 4, publicScore: 0 },
        { userId: 'demo_p2_babatunde', displayName: 'Babatunde A.', avatarId: 'modern_male_mature', seatIndex: 1, ready: true, buyInConfirmed: true, joinedAtUtc: '2026-12-16T17:51:00.000Z', cardCount: 6, publicScore: 0 },
        { userId: 'demo_p3_funmi', displayName: 'Funmilayo K.', avatarId: 'yoruba_female_funmilayo', seatIndex: 2, ready: true, buyInConfirmed: true, joinedAtUtc: '2026-12-16T17:52:00.000Z', cardCount: 5, publicScore: 0 },
      ],
      waitingListCount: 1,
      spectatorCount: 12,
      currentRound: 1,
      liveBroadcastAvailable: true,
      cancellationPolicy: 'Free friendly room — leave anytime between hands.',
    },
    {
      roomId: 'demo_room_scheduled_cup',
      invitationCode: 'TRC-CUP26',
      competitionName: 'TRC Lagos December Championship Cup',
      roomName: 'Scheduled 2,000 Coin Qualifier',
      description: 'Booked scheduled event with 2,000 TRC Coin buy-in, 32-player elimination bracket, Top 3 payouts.',
      bannerStyle: 'heritage_weave',
      hostUserId: 'demo_host_trc',
      hostDisplayName: 'TRC Events Desk',
      hostAvatarId: 'yoruba_female_funmilayo',
      visibility: 'public',
      roomType: 'scheduled_competition',
      isPaid: true,
      buyInAmount: 2000,
      prizeFormula: PRIZE_PRESETS.top_three_70_20_10,
      lockedFinancialTerms: false,
      minParticipants: 6,
      maxParticipants: 6,
      autoStartWhenFull: false,
      rulesetId: 'TRC_WHOT_STANDARD_V1',
      rulesetName: 'TRC WHOT Standard',
      rulesetVersion: '1.0.0',
      isCustomRuleset: false,
      cardTheme: 'heritage_textile',
      tableTheme: 'heritage_indigo',
      loungeTheme: 'enugu_heritage',
      matchFormat: 'best_of_3',
      durationMinutes: 45,
      scheduledStartUtc: '2026-12-18T19:00:00.000Z',
      registrationClosesUtc: '2026-12-18T18:45:00.000Z',
      spectatorsAllowed: true,
      allowReplacementBetweenRounds: false,
      status: 'registration_open',
      participants: [
        { userId: 'demo_host_trc', displayName: 'TRC Events Desk', avatarId: 'yoruba_female_funmilayo', seatIndex: 0, ready: true, buyInConfirmed: true, joinedAtUtc: '2026-12-16T16:00:00.000Z' },
        { userId: 'demo_p2_emeka', displayName: 'Emeka Nwosu', avatarId: 'igbo_male_emeka', seatIndex: 1, ready: true, buyInConfirmed: true, joinedAtUtc: '2026-12-16T16:20:00.000Z' },
      ],
      waitingListCount: 0,
      spectatorCount: 8,
      currentRound: 1,
      liveBroadcastAvailable: true,
      cancellationPolicy: 'Full 100% refund if cancelled prior to registration close.',
    },
    {
      roomId: 'demo_room_private_secret',
      invitationCode: 'TRC-PRIV99',
      competitionName: 'Private Family Whot Night',
      roomName: 'Invite-Only Table',
      description: 'Private passcode room — must NEVER appear in public search listings.',
      bannerStyle: 'royal_gold',
      hostUserId: 'demo_host_babatunde',
      hostDisplayName: 'Babatunde A.',
      hostAvatarId: 'modern_male_mature',
      visibility: 'invite_only',
      roomType: 'private_invitation',
      passcodeHash: 'demo_pass_4422',
      isPaid: false,
      buyInAmount: 0,
      prizeFormula: PRIZE_PRESETS.winner_takes_all,
      lockedFinancialTerms: false,
      minParticipants: 2,
      maxParticipants: 4,
      autoStartWhenFull: false,
      rulesetId: 'CLASSIC_WHOT_V1',
      rulesetName: 'Classic Household Whot',
      rulesetVersion: '1.0.0',
      isCustomRuleset: false,
      cardTheme: 'classic_nigerian',
      tableTheme: 'royal_mahogany',
      loungeTheme: 'abuja_diplomatic',
      matchFormat: 'single_round',
      durationMinutes: 30,
      spectatorsAllowed: false,
      allowReplacementBetweenRounds: false,
      status: 'registration_open',
      participants: [
        { userId: 'demo_host_babatunde', displayName: 'Babatunde A.', avatarId: 'modern_male_mature', seatIndex: 0, ready: true, buyInConfirmed: true, joinedAtUtc: '2026-12-16T17:00:00.000Z' },
      ],
      waitingListCount: 0,
      spectatorCount: 0,
      currentRound: 1,
      liveBroadcastAvailable: false,
      cancellationPolicy: 'Private friendly match.',
    },
  ];
}
