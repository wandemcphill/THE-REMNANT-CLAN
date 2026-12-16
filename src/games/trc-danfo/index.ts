/**
 * TRC Danfo — Public Module Export Surface for The Remnant Clan (TRC) Host Platform
 */

export { TRCDanfoGame, type TRCDanfoGameProps } from './TRCDanfoGame';

export type {
  BridgeResult,
  BridgeStatus,
  TRCAdImpressionReport,
  TRCPlatformBridge,
  TRCPlayerIdentity,
  TRCWalletSummary,
  TRCWalletOperationRequest,
  TRCWalletOperationReceipt,
  TRCGiftItem,
  TRCGiftRecipient,
  TRCGiftRecord,
  TRCProfitRankingEntry,
  TRCCompetitionRecord,
  TRCSpectatorSession,
} from './bridge/TRCPlatformBridge';

export {
  createVerifiedLocalDevelopmentBridge,
  DEFAULT_LOCAL_DEV_PLAYER,
  DEV_DEFAULT_PLAYER,
} from './bridge/localDevelopmentAdapter';

export type {
  AdCampaign,
  BillboardSlot,
  CameraMode,
  CareerSaveData,
  CargoContract,
  ConductorProfile,
  DanfoDuelSession,
  DriverCustomization,
  EconomyState,
  GamePhase,
  GameSettings,
  HUDTelemetrySnapshot,
  OwnedVehicle,
  RoutePlan,
  VehicleClassId,
  VehicleSpec,
  WeatherType,
} from './types';
