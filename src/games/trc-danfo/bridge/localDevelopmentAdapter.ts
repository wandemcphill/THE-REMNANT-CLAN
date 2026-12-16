/**
 * TRC Danfo — Local Development Adapter for `TRCPlatformBridge`
 *
 * Allows complete end-to-end gameplay and integration testing without live TRC production APIs.
 * Every record produced by this adapter carries `isDevelopmentData: true` so it is visibly
 * distinguishable from real TRC platform accounts, wallets, leaderboards, and ad billing.
 */

import type { AdCampaign, CareerSaveData } from '../types';
import { INITIAL_AD_CAMPAIGNS } from '../game/config/gameData';
import { loadCareerLocal, saveCareerLocal } from '../game/persistence/saveService';
import type {
  BridgeResult,
  TRCCompetitionRecord,
  TRCGiftItem,
  TRCGiftRecipient,
  TRCGiftRecord,
  TRCPlatformBridge,
  TRCPlayerIdentity,
  TRCProfitRankingEntry,
  TRCSpectatorSession,
  TRCWalletOperationReceipt,
} from './TRCPlatformBridge';

function okDev<T>(data: T): BridgeResult<T> {
  return {
    status: 'success',
    data,
    isDevelopmentData: true,
    timestampIso: new Date().toISOString(),
  };
}

function failDev<T>(errorCode: string, errorMessage: string): BridgeResult<T> {
  return {
    status: 'failure',
    errorCode,
    errorMessage,
    isDevelopmentData: true,
    timestampIso: new Date().toISOString(),
  };
}

export const DEV_DEFAULT_PLAYER: TRCPlayerIdentity = {
  playerId: 'dev_trc_driver_001',
  username: 'dev_lagos_driver',
  displayName: 'Tunde Balogun (Dev Preview)',
  avatarInitials: 'TB',
  clanRole: 'dev_preview',
  isAuthenticatedByTRC: false,
  isDevelopmentIdentity: true,
  permissions: {
    canPlayCareer: true,
    canEnterDanfoDuel: true,
    canSpectate: true,
    canSendGifts: true,
    canManageAds: true,
    canAccessPlatformWallet: true,
  },
};

export const DEFAULT_LOCAL_DEV_PLAYER: TRCPlayerIdentity = DEV_DEFAULT_PLAYER;

const DEV_GIFT_CATALOG: TRCGiftItem[] = [
  {
    id: 'gift_fuel_voucher',
    name: 'Lagos Fuel Support',
    description: 'Send a celebratory fuel appreciation gift to a fellow clan driver (Dev Test)',
    costTrcCoins: 50,
    iconKey: 'fuel_voucher',
  },
  {
    id: 'gift_horn_gold',
    name: 'Golden Danfo Horn',
    description: 'Honor a smooth driver navigating Third Mainland Bridge (Dev Test)',
    costTrcCoins: 120,
    iconKey: 'horn_gold',
  },
  {
    id: 'gift_danfo_spray',
    name: 'Eko Custom Spray Badge',
    description: 'Spotlight a top-ranked commercial transport owner (Dev Test)',
    costTrcCoins: 250,
    iconKey: 'danfo_spray',
  },
];

const DEV_RECIPIENTS: TRCGiftRecipient[] = [
  {
    playerId: 'dev_clan_ada',
    displayName: 'Adaeze Nwosu',
    username: 'ada_korope',
    currentDistrict: 'Victoria Island',
    online: true,
  },
  {
    playerId: 'dev_clan_kunle',
    displayName: 'Kunle Adebayo',
    username: 'kunle_3mb',
    currentDistrict: 'Maryland Junction',
    online: true,
  },
  {
    playerId: 'dev_clan_ibrahim',
    displayName: 'Ibrahim Bello',
    username: 'ibro_ojota',
    currentDistrict: 'Ojota Motor Park',
    online: false,
  },
];

const DEV_SPECTATOR_SESSIONS: TRCSpectatorSession[] = [
  {
    sessionId: 'spec_local_danfo_1',
    driverName: 'Kunle Adebayo (AI Sim)',
    vehicleClass: 'yellow_danfo',
    district: 'Ikorodu Road -> Yaba',
    viewersCount: 14,
    isLiveMultiplayer: false,
  },
  {
    sessionId: 'spec_local_korope_2',
    driverName: 'Adaeze Nwosu (AI Sim)',
    vehicleClass: 'white_korope',
    district: 'Third Mainland -> Marina',
    viewersCount: 9,
    isLiveMultiplayer: false,
  },
  {
    sessionId: 'spec_local_keke_3',
    driverName: 'Ibrahim Bello (AI Sim)',
    vehicleClass: 'keke_napep',
    district: 'Ojota -> Anthony',
    viewersCount: 6,
    isLiveMultiplayer: false,
  },
];

export function createLocalDevelopmentBridge(
  overridePlayer?: Partial<TRCPlayerIdentity>,
): TRCPlatformBridge {
  const activePlayer: TRCPlayerIdentity = {
    ...DEV_DEFAULT_PLAYER,
    ...overridePlayer,
    permissions: {
      ...DEV_DEFAULT_PLAYER.permissions,
      ...(overridePlayer?.permissions || {}),
    },
  };

  let devTrcCoinBalance = 1_500; // Local test TRC Coins only — never real TRC currency
  const seenIdempotencyKeys = new Map<string, TRCWalletOperationReceipt>();
  const giftHistory: TRCGiftRecord[] = [];
  const duelHistory: TRCCompetitionRecord[] = [];
  let campaigns: AdCampaign[] = INITIAL_AD_CAMPAIGNS.map((c) => ({ ...c }));

  let rankings: TRCProfitRankingEntry[] = [
    {
      rank: 1,
      playerId: 'dev_clan_ada',
      displayName: 'Adaeze Nwosu',
      seasonNumber: 1,
      netProfitNaira: 1_940_000,
      grossRevenueNaira: 2_680_000,
      operatingExpensesNaira: 740_000,
      completedTrips: 142,
      primaryVehicle: 'white_korope',
      isDevelopmentData: true,
    },
    {
      rank: 2,
      playerId: 'dev_clan_kunle',
      displayName: 'Kunle Adebayo',
      seasonNumber: 1,
      netProfitNaira: 1_480_000,
      grossRevenueNaira: 2_210_000,
      operatingExpensesNaira: 730_000,
      completedTrips: 118,
      primaryVehicle: 'yellow_danfo',
      isDevelopmentData: true,
    },
    {
      rank: 3,
      playerId: 'dev_clan_ibrahim',
      displayName: 'Ibrahim Bello',
      seasonNumber: 1,
      netProfitNaira: 625_000,
      grossRevenueNaira: 910_000,
      operatingExpensesNaira: 285_000,
      completedTrips: 74,
      primaryVehicle: 'keke_napep',
      isDevelopmentData: true,
    },
  ];

  const bridge: TRCPlatformBridge = {
    mode: 'local_development',
    adapterLabel: 'Local Development Adapter (Simulated TRC Services)',

    identity: {
      async getCurrentPlayer() {
        return okDev(activePlayer);
      },
      async getPermissions() {
        return okDev(activePlayer.permissions);
      },
    },

    wallet: {
      async getWalletSummary() {
        return okDev({
          trcCoinBalance: devTrcCoinBalance,
          currencyLabel: 'TRC Coins',
          walletStatus: 'connected',
          note: 'Local Dev Sandbox Balance — Not Connected to Live TRC Wallet',
        });
      },
      async requestOperation(req) {
        if (seenIdempotencyKeys.has(req.idempotencyKey)) {
          return okDev(seenIdempotencyKeys.get(req.idempotencyKey)!);
        }
        if (req.amountTrcCoins <= 0) {
          return failDev('INVALID_AMOUNT', 'Wallet operation amount must be positive.');
        }
        if (req.amountTrcCoins > devTrcCoinBalance) {
          return failDev(
            'INSUFFICIENT_TRC_COINS',
            `Need ${req.amountTrcCoins} TRC Coins (Dev Sandbox balance: ${devTrcCoinBalance}).`,
          );
        }
        devTrcCoinBalance -= req.amountTrcCoins;
        const receipt: TRCWalletOperationReceipt = {
          transactionId: `dev_tx_${Date.now().toString(36)}`,
          idempotencyKey: req.idempotencyKey,
          verifiedByServer: false,
          amountTrcCoins: req.amountTrcCoins,
          resultingBalance: devTrcCoinBalance,
          status: 'confirmed',
          message: `Simulated Dev Wallet debit (${req.memo})`,
        };
        seenIdempotencyKeys.set(req.idempotencyKey, receipt);
        return okDev(receipt);
      },
    },

    gifting: {
      async getCatalog() {
        return okDev(DEV_GIFT_CATALOG);
      },
      async getEligibleRecipients() {
        return okDev(DEV_RECIPIENTS);
      },
      async sendGift({ idempotencyKey, recipientId, giftId }) {
        const gift = DEV_GIFT_CATALOG.find((g) => g.id === giftId);
        const recipient = DEV_RECIPIENTS.find((r) => r.playerId === recipientId);
        if (!gift || !recipient) {
          return failDev('INVALID_GIFT_REQUEST', 'Gift item or recipient not found.');
        }
        const walletRes = await bridge.wallet.requestOperation({
          idempotencyKey,
          operationType: 'gift_transfer',
          amountTrcCoins: gift.costTrcCoins,
          referenceId: recipient.playerId,
          memo: `Gift ${gift.name} to ${recipient.displayName}`,
        });
        if (walletRes.status !== 'success') {
          return failDev(
            walletRes.errorCode || 'WALLET_REJECTED',
            walletRes.errorMessage || 'Wallet rejected gift transfer.',
          );
        }
        const record: TRCGiftRecord = {
          giftTransactionId: `dev_gift_${Date.now().toString(36)}`,
          recipientId: recipient.playerId,
          recipientName: recipient.displayName,
          giftId: gift.id,
          giftName: gift.name,
          costTrcCoins: gift.costTrcCoins,
          sentAtIso: new Date().toISOString(),
          status: 'confirmed',
          isDevelopmentData: true,
        };
        giftHistory.unshift(record);
        return okDev(record);
      },
      async getGiftHistory() {
        return okDev([...giftHistory]);
      },
    },

    progression: {
      async submitSeasonResult(params) {
        const existingIdx = rankings.findIndex((r) => r.playerId === params.playerId);
        const entry: TRCProfitRankingEntry = {
          rank: 0,
          playerId: params.playerId,
          displayName: params.displayName,
          seasonNumber: params.seasonNumber,
          netProfitNaira: params.netProfitNaira,
          grossRevenueNaira: params.grossRevenueNaira,
          operatingExpensesNaira: params.operatingExpensesNaira,
          completedTrips: params.completedTrips,
          primaryVehicle: params.primaryVehicle,
          isCurrentPlayer: true,
          isDevelopmentData: true,
        };
        if (existingIdx >= 0) rankings[existingIdx] = entry;
        else rankings.push(entry);

        rankings = rankings
          .sort((a, b) => b.netProfitNaira - a.netProfitNaira)
          .map((item, idx) => ({ ...item, rank: idx + 1 }));

        return okDev({ accepted: true });
      },
      async getProfitRankings(seasonNumber) {
        return okDev(
          rankings
            .filter((r) => r.seasonNumber === seasonNumber || seasonNumber >= 1)
            .sort((a, b) => b.netProfitNaira - a.netProfitNaira)
            .map((item, idx) => ({ ...item, rank: idx + 1 })),
        );
      },
    },

    competition: {
      async getHistory() {
        return okDev([...duelHistory]);
      },
      async submitMatchResult(record) {
        const saved: TRCCompetitionRecord = {
          ...record,
          matchId: `dev_duel_${Date.now().toString(36)}`,
          playedAtIso: new Date().toISOString(),
        };
        duelHistory.unshift(saved);
        return okDev(saved);
      },
    },

    spectator: {
      async listAvailableSessions() {
        return okDev(DEV_SPECTATOR_SESSIONS);
      },
      async joinSession(sessionId) {
        const found = DEV_SPECTATOR_SESSIONS.find((s) => s.sessionId === sessionId);
        if (!found) return failDev('SESSION_NOT_FOUND', 'Spectator session unavailable.');
        return okDev(found);
      },
      async leaveSession() {
        return okDev({ exited: true });
      },
    },

    persistence: {
      async loadCareer(playerId) {
        const loaded = await loadCareerLocal(playerId);
        return okDev(loaded);
      },
      async saveCareer(save: CareerSaveData) {
        await saveCareerLocal(save);
        return okDev({ savedAtIso: new Date().toISOString() });
      },
      async syncSettings() {
        return okDev({ synced: true });
      },
    },

    advertising: {
      async getActiveCampaigns() {
        return okDev(campaigns.map((c) => ({ ...c })));
      },
      async submitCampaignBooking(input) {
        const created: AdCampaign = {
          ...input,
          id: `dev_camp_${Date.now().toString(36)}`,
          estimatedImpressions: 0,
          completedVideoPlays: 0,
          isDevelopmentData: true,
        };
        // Replace campaign for same billboard or append
        campaigns = [created, ...campaigns.filter((c) => c.billboardId !== input.billboardId)];
        return okDev(created);
      },
      async reportImpressions(report) {
        const target = campaigns.find((c) => c.id === report.campaignId);
        if (target) {
          target.estimatedImpressions += report.estimatedImpressionsDelta;
          target.completedVideoPlays += report.completedVideoPlaysDelta;
        }
        return okDev({ recorded: true });
      },
    },
  };

  return bridge;
}

export function createVerifiedLocalDevelopmentBridge(
  overridePlayer?: Partial<TRCPlayerIdentity>,
): TRCPlatformBridge {
  return createLocalDevelopmentBridge(overridePlayer);
}
