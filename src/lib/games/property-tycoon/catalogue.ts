import boardJson from "./data/board_config.json";
import districtsJson from "./data/district_catalogue.json";
import propertiesJson from "./data/property_catalogue.json";
import developmentJson from "./data/property_development.json";
import utilitiesJson from "./data/utility_catalogue.json";
import eventsJson from "./data/event_catalogue.json";
import seasonalJson from "./data/seasonal_event_schedule.json";
import prisonJson from "./data/prison_config.json";
import transportJson from "./data/prison_transport_config.json";
import trafficJson from "./data/traffic_event_config.json";
import policeJson from "./data/checkpoint_config.json";
import agberoJson from "./data/agbero_event_config.json";
import roomRulesJson from "./data/room_rules.json";
import tournamentJson from "./data/tournament_config.json";
import samplePlayersJson from "./data/sample_players.json";

export type TileType =
  | "START"
  | "PROPERTY"
  | "AGBERO_CHECKPOINT"
  | "POLICE_CHECKPOINT"
  | "PRISON_KIRIKIRI"
  | "PRISON_IKOYI"
  | "THEATRICAL_EVENT"
  | "SEASONAL_EVENT"
  | "TRAFFIC_GRIDLOCK";

export interface BoardTile {
  index: number;
  id: string;
  type: TileType;
  name: string;
  district_id: string;
  property_id?: string;
  checkpoint_id?: string;
  prison_id?: string;
  event_pool?: string;
  traffic_zone_id?: string;
}

export interface PropertyMeta {
  id: string;
  name: string;
  district_id: string;
  category: string;
  purchase_value: number;
  base_rent: number;
  development_cost: number;
  applicable_events: string[];
}

export interface DevelopmentTier {
  level: number;
  code: string;
  label: string;
  rent_multiplier: number;
  valuation_bonus: number;
  construction_duration_sec: number;
}

export interface UtilityMeta {
  id: string;
  name: string;
  category: string;
  cost: number;
  rent_bonus_pct: number;
  event_mitigation: string[];
}

export interface CatalogueChoice {
  id: string;
  label: string;
  cash_delta: number;
  turn_delay?: number;
  requires_utility?: string;
  outcome_text: string;
}

export interface CatalogueEvent {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  dialogue: string;
  scene_ref: string;
  mitigated_by_utility?: string | string[];
  choices: CatalogueChoice[];
}

export interface PrisonMeta {
  prison_id: "kirikiri_prison" | "ikoyi_prison";
  display_name: string;
  banner_text: string;
  transport_vehicle_id: "veh_yellow_danfo" | "veh_white_korope";
  board_tile_index: number;
  max_turns_restricted: number;
  bail_amount_demo: number;
}

export interface PrisonRule {
  rule_id: string;
  offence_code: string;
  min_repeat_visit_count: number;
  max_repeat_visit_count: number;
  preferred_tile: number;
  assigned_prison_id: "kirikiri_prison" | "ikoyi_prison";
  event_id: string;
}

export interface VehicleMeta {
  vehicle_id: "veh_yellow_danfo" | "veh_white_korope";
  name: string;
  assigned_prison_id: "kirikiri_prison" | "ikoyi_prison";
  transit_duration_sec: number;
  primary_color_hex: string;
}

export interface TrafficZoneMeta {
  zone_id: string;
  district_id: string;
  title: string;
  message: string;
  affected_tile_indices: number[];
  intensity: string;
  vehicle_queue_count: number;
  turn_delay: number;
  alternative_route_cost: number;
}

export interface CheckpointMeta {
  checkpoint_id: string;
  tile_index: number;
  district_id: string;
  title: string;
  dialogue: string;
  choices: {
    id: string;
    label: string;
    cash_delta: number;
    turn_delay?: number;
    outcome_text: string;
  }[];
}

export interface SeasonalSlot {
  schedule_id: string;
  trigger_round: number;
  season_window: string;
  event_id: string;
  label: string;
}

export interface TopUpPack {
  pack_id: string;
  label: string;
  amount: number;
}

export interface SamplePlayer {
  seat: number;
  role_archetype: string;
  color_hex: string;
}

export const BOARD_TILES = (boardJson as unknown as { tiles: BoardTile[] }).tiles;
export const TILE_COUNT = BOARD_TILES.length;
export const START_STIPEND = (boardJson as unknown as { start_pass_stipend_demo: number })
  .start_pass_stipend_demo;

export const DISTRICTS = (districtsJson as unknown as { districts: { id: string; name: string; tier: number }[] })
  .districts;

export const PROPERTIES = (propertiesJson as unknown as { properties: PropertyMeta[] }).properties;
export const PROPERTY_BY_ID: Record<string, PropertyMeta> = Object.fromEntries(
  PROPERTIES.map((p) => [p.id, p]),
);
export const TILE_BY_PROPERTY: Record<string, number> = Object.fromEntries(
  BOARD_TILES.filter((t) => t.property_id).map((t) => [t.property_id as string, t.index]),
);

export const DEVELOPMENT_TIERS = (developmentJson as unknown as { tiers: DevelopmentTier[] }).tiers;
export const MAX_LEVEL = DEVELOPMENT_TIERS.length - 1;

export const UTILITIES = (utilitiesJson as unknown as { utilities: UtilityMeta[] }).utilities;
export const UTILITY_BY_ID: Record<string, UtilityMeta> = Object.fromEntries(
  UTILITIES.map((u) => [u.id, u]),
);

export const EVENTS = (eventsJson as unknown as { events: CatalogueEvent[] }).events;
export const EVENT_BY_ID: Record<string, CatalogueEvent> = Object.fromEntries(
  EVENTS.map((e) => [e.id, e]),
);

export const SEASONAL_ROTATION = (seasonalJson as unknown as { rotation_order: SeasonalSlot[] })
  .rotation_order;
/** Events owned by the seasonal scheduler. They must never be drawn by random tile decks. */
export const SEASONAL_EVENT_IDS = new Set(SEASONAL_ROTATION.map((s) => s.event_id));

export const PRISONS = (prisonJson as unknown as { prisons: PrisonMeta[] }).prisons;
export const PRISON_RULES = (prisonJson as unknown as { assignment_rules: PrisonRule[] })
  .assignment_rules;
export const PRISON_BY_ID: Record<string, PrisonMeta> = Object.fromEntries(
  PRISONS.map((p) => [p.prison_id, p]),
);
export const VEHICLES = (transportJson as unknown as { vehicles: VehicleMeta[] }).vehicles;
export const VEHICLE_BY_ID: Record<string, VehicleMeta> = Object.fromEntries(
  VEHICLES.map((v) => [v.vehicle_id, v]),
);

export const TRAFFIC_ZONES = (trafficJson as unknown as { traffic_zones: TrafficZoneMeta[] })
  .traffic_zones;
export const TRAFFIC_ZONE_BY_ID: Record<string, TrafficZoneMeta> = Object.fromEntries(
  TRAFFIC_ZONES.map((z) => [z.zone_id, z]),
);

export const POLICE_CHECKPOINTS = (policeJson as unknown as { checkpoints: CheckpointMeta[] })
  .checkpoints;
export const AGBERO_CHECKPOINTS = (agberoJson as unknown as { checkpoints: CheckpointMeta[] })
  .checkpoints;

const roomRules = roomRulesJson as unknown as {
  min_players: number;
  max_players: number;
  economy_modes: {
    mode_id: string;
    starting_balance_demo: number;
    platform_fee_pct: number;
    allow_topup: boolean;
    permitted_topup_packs_demo?: TopUpPack[];
  }[];
  completion_objectives: { objective_id: string; default_duration_sec: number }[];
};
export const MIN_PLAYERS = roomRules.min_players;
export const MAX_PLAYERS = roomRules.max_players;
export const ECONOMY_MODES = roomRules.economy_modes;
export const DEFAULT_DURATION_SEC =
  roomRules.completion_objectives.find((o) => o.objective_id === "TIMED_CHAMPIONSHIP")
    ?.default_duration_sec ?? 900;
export const CAPITALIST_TOPUP_PACKS: TopUpPack[] =
  roomRules.economy_modes.find((m) => m.mode_id === "CAPITALIST")?.permitted_topup_packs_demo ?? [];

export const TOURNAMENT = tournamentJson as unknown as {
  tournament_id: string;
  max_entrants: number;
  players_per_table: number;
  prize_distribution: { place: number; share_pct: number }[];
  rounds: { round_number: number; table_count: number; advancing_per_table: number }[];
};

export const SAMPLE_PLAYERS = (samplePlayersJson as unknown as { players: SamplePlayer[] }).players;

export function startingCashForMode(mode: string): number {
  return ECONOMY_MODES.find((m) => m.mode_id === mode)?.starting_balance_demo ?? 1_500_000;
}

export function platformFeeForMode(mode: string): number {
  return ECONOMY_MODES.find((m) => m.mode_id === mode)?.platform_fee_pct ?? 0;
}
