/**
 * TRC Platform Bridge Contract (`TRCPlatformBridge`)
 *
 * Authoritative boundary between the self-contained TRC Danfo game module
 * and The Remnant Clan (TRC) host React platform.
 *
 * Integration rule:
 * - Cursor maps these interfaces to the real TRC production APIs/stores.
 * - The game NEVER implements a second authentication system or competing TRC Wallet.
 * - Every bridge response carries an explicit status (`success | failure | pending | disconnected`)
 *   and `isDevelopmentData` flag so local test outputs are never confused with live TRC records.
 */

import type { AdCampaign, CareerSaveData, GameSettings, VehicleClassId } from '../types';

export type BridgeStatus = 'success' | 'failure' | 'pending' | 'disconnected';

export interface BridgeResult<T> {
  status: BridgeStatus;
  data?: T;
  errorCode?: string;
  errorMessage?: string;
  /** True strictly when produced by the local development adapter */
  isDevelopmentData: boolean;
  timestampIso: string;
}

export interface TRCPlayerIdentity {
  playerId: string;
  username: string;
  displayName: string;
  avatarInitials: string;
  clanRole: 'member' | 'driver' | 'moderator' | 'ad_admin' | 'dev_preview';
  isAuthenticatedByTRC: boolean;
  isDevelopmentIdentity: boolean;
  permissions: {
    canPlayCareer: boolean;
    canEnterDanfoDuel: boolean;
    canSpectate: boolean;
    canSendGifts: boolean;
    canManageAds: boolean;
    canAccessPlatformWallet: boolean;
  };
}

export interface TRCWalletSummary {
  /** Authoritative TRC Coin balance owned by host platform (NOT in-game Naira) */
  trcCoinBalance: number;
  currencyLabel: 'TRC Coins';
  walletStatus: 'connected' | 'read_only' | 'disconnected';
  note: string;
}

export interface TRCWalletOperationRequest {
  idempotencyKey: string;
  operationType: 'duel_entry' | 'gift_transfer' | 'ad_booking_request';
  amountTrcCoins: number;
  referenceId: string;
  memo: string;
}

export interface TRCWalletOperationReceipt {
  transactionId: string;
  idempotencyKey: string;
  verifiedByServer: boolean;
  amountTrcCoins: number;
  resultingBalance: number;
  status: 'confirmed' | 'rejected' | 'pending';
  message: string;
}

export interface TRCGiftItem {
  id: string;
  name: string;
  description: string;
  costTrcCoins: number;
  iconKey: 'horn_gold' | 'fuel_voucher' | 'danfo_spray' | 'vip_commendation';
}

export interface TRCGiftRecipient {
  playerId: string;
  displayName: string;
  username: string;
  currentDistrict: string;
  online: boolean;
}

export interface TRCGiftRecord {
  giftTransactionId: string;
  recipientId: string;
  recipientName: string;
  giftId: string;
  giftName: string;
  costTrcCoins: number;
  sentAtIso: string;
  status: 'confirmed' | 'rejected' | 'pending';
  isDevelopmentData: boolean;
}

export interface TRCProfitRankingEntry {
  rank: number;
  playerId: string;
  displayName: string;
  seasonNumber: number;
  netProfitNaira: number;
  grossRevenueNaira: number;
  operatingExpensesNaira: number;
  completedTrips: number;
  primaryVehicle: VehicleClassId;
  isCurrentPlayer?: boolean;
  isDevelopmentData: boolean;
}

export interface TRCCompetitionRecord {
  matchId: string;
  opponentName: string;
  routeLabel: string;
  playerEarningsNaira: number;
  opponentEarningsNaira: number;
  outcome: 'won' | 'lost' | 'draw';
  playedAtIso: string;
  isLocalSimulation: boolean;
}

export interface TRCSpectatorSession {
  sessionId: string;
  driverName: string;
  vehicleClass: VehicleClassId;
  district: string;
  viewersCount: number;
  isLiveMultiplayer: boolean;
  x?: number;
  y?: number;
  z?: number;
  heading?: number;
  speedKmh?: number;
  passengers?: number;
  earningsNaira?: number;
}

export interface TRCLiveDriverBroadcast {
  sessionId: string;
  playerId: string;
  driverName: string;
  vehicleClass: VehicleClassId;
  district: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  speedKmh: number;
  passengers: number;
  earningsNaira: number;
  ts: number;
}

export type TRCRealtimeConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface TRCRealtimeBridge {
  broadcastPosition(payload: TRCLiveDriverBroadcast): void;
  onDriverUpdate(cb: (payload: TRCLiveDriverBroadcast) => void): () => void;
  onConnectionChange?(cb: (state: TRCRealtimeConnectionState) => void): () => void;
  getConnectionState?(): TRCRealtimeConnectionState;
  sendHeartbeat?(
    payload: Omit<TRCLiveDriverBroadcast, 'playerId' | 'ts'> & {
      isCompetition?: boolean;
      competitionRoute?: string | null;
    },
  ): Promise<void>;
  endSession?(): Promise<void>;
}

export interface TRCAdImpressionReport {
  billboardId: string;
  campaignId: string;
  estimatedImpressionsDelta: number;
  completedVideoPlaysDelta: number;
  timePhase: string;
  trafficDensity: number;
  avgSpeedKmh: number;
  isSimulationEstimate: boolean;
}

export interface TRCPlatformBridge {
  readonly mode: 'trc_production' | 'local_development';
  readonly adapterLabel: string;
  realtime?: TRCRealtimeBridge;

  identity: {
    getCurrentPlayer(): Promise<BridgeResult<TRCPlayerIdentity>>;
    getPermissions(playerId: string): Promise<BridgeResult<TRCPlayerIdentity['permissions']>>;
  };

  wallet: {
    getWalletSummary(playerId: string): Promise<BridgeResult<TRCWalletSummary>>;
    requestOperation(req: TRCWalletOperationRequest): Promise<BridgeResult<TRCWalletOperationReceipt>>;
  };

  gifting: {
    getCatalog(): Promise<BridgeResult<TRCGiftItem[]>>;
    getEligibleRecipients(): Promise<BridgeResult<TRCGiftRecipient[]>>;
    sendGift(params: {
      idempotencyKey: string;
      recipientId: string;
      giftId: string;
      recipientName?: string;
      note?: string;
    }): Promise<BridgeResult<TRCGiftRecord>>;
    getGiftHistory(playerId: string): Promise<BridgeResult<TRCGiftRecord[]>>;
  };

  progression: {
    submitSeasonResult(params: {
      playerId: string;
      displayName: string;
      seasonNumber: number;
      netProfitNaira: number;
      grossRevenueNaira: number;
      operatingExpensesNaira: number;
      completedTrips: number;
      primaryVehicle: VehicleClassId;
    }): Promise<BridgeResult<{ accepted: boolean }>>;
    getProfitRankings(seasonNumber: number): Promise<BridgeResult<TRCProfitRankingEntry[]>>;
  };

  competition: {
    getHistory(playerId: string): Promise<BridgeResult<TRCCompetitionRecord[]>>;
    submitMatchResult(record: Omit<TRCCompetitionRecord, 'matchId' | 'playedAtIso'>): Promise<BridgeResult<TRCCompetitionRecord>>;
  };

  spectator: {
    listAvailableSessions(): Promise<BridgeResult<TRCSpectatorSession[]>>;
    joinSession(sessionId: string): Promise<BridgeResult<TRCSpectatorSession>>;
    leaveSession(sessionId: string): Promise<BridgeResult<{ exited: boolean }>>;
  };

  persistence: {
    loadCareer(playerId: string): Promise<BridgeResult<CareerSaveData | null>>;
    saveCareer(save: CareerSaveData): Promise<BridgeResult<{ savedAtIso: string }>>;
    syncSettings(playerId: string, settings: GameSettings): Promise<BridgeResult<{ synced: boolean }>>;
  };

  advertising: {
    getActiveCampaigns(): Promise<BridgeResult<AdCampaign[]>>;
    submitCampaignBooking(campaign: Omit<AdCampaign, 'id' | 'estimatedImpressions' | 'completedVideoPlays' | 'isDevelopmentData'>): Promise<BridgeResult<AdCampaign>>;
    reportImpressions(report: TRCAdImpressionReport): Promise<BridgeResult<{ recorded: boolean }>>;
  };
}
