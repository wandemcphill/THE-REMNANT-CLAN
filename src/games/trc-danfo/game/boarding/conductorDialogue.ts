/**
 * TRC Danfo — Contextual Nigerian Conductor Dialogue & Operations Advisor
 *
 * Strictly grounded in driving circumstances, traffic, weather, maintenance,
 * and behavioural passenger cues — never demographics, ethnicity, or poverty indicators.
 */

import type { ConductorProfile, TimePhase, WeatherType } from '../../types';

export type ConductorContextEvent =
  | 'rush_hour_call'
  | 'rain_demand'
  | 'flood_warning'
  | 'traffic_jam'
  | 'low_fuel'
  | 'high_wear'
  | 'agbero_alert'
  | 'unusual_offer_behaviour'
  | 'boarding_opportunity'
  | 'smooth_profit';

export interface ConductorLineResult {
  speaker: string;
  line: string;
  urgency: 'info' | 'warn' | 'opportunity';
}

export function getConductorDialogue(params: {
  conductor: ConductorProfile | null;
  event: ConductorContextEvent;
  destinationName?: string;
  weather?: WeatherType;
  timePhase?: TimePhase;
  availableSeats?: number;
  amountNaira?: number;
}): ConductorLineResult {
  const speaker = params.conductor ? params.conductor.nickname : 'Inside Mind';
  const dest = params.destinationName || 'Oshodi';
  const seats = params.availableSeats ?? 2;

  switch (params.event) {
    case 'rush_hour_call':
      return {
        speaker,
        line: `"${dest}! ${dest}! Hold your change o, rush hour don start — ${seats} seat remain, enter sharp!"`,
        urgency: 'opportunity',
      };
    case 'rain_demand':
      return {
        speaker,
        line: `"Oga, rain dey fall — passengers full bus stop! Slow down pull over neatly make we pack ${dest} straight."`,
        urgency: 'opportunity',
      };
    case 'flood_warning':
      return {
        speaker,
        line: `"Water don cover that side o! Oga, follow alternative lane before water enter exhaust or tyre slip."`,
        urgency: 'warn',
      };
    case 'traffic_jam':
      return {
        speaker,
        line: `"Go-slow tight front here. Check Map for shortcut or low-traffic corridor make fuel no waste."`,
        urgency: 'warn',
      };
    case 'low_fuel':
      return {
        speaker,
        line: `"Oga, fuel gauge don enter reserve! Let's enter next filling station before engine cough."`,
        urgency: 'warn',
      };
    case 'high_wear':
      return {
        speaker,
        line: `"Engine/brake dey make sound o. Mechanic bay better pass breakdown inside Ojota traffic!"`,
        urgency: 'warn',
      };
    case 'agbero_alert':
      return {
        speaker,
        line: `"Park boys dey wave ahead. Keep small cash ready — I fit negotiate am down neatly."`,
        urgency: 'info',
      };
    case 'unusual_offer_behaviour':
      return {
        speaker,
        line: `"Oga, shine your eye: dem dey rush us sharply and offer over double fare for quiet drop-off. Confirm route well first."`,
        urgency: 'warn',
      };
    case 'boarding_opportunity':
      return {
        speaker,
        line: `"${seats} seat dey free! Commuters waving for ${dest} — pull over right-hand kerb safely."`,
        urgency: 'opportunity',
      };
    case 'smooth_profit':
      return {
        speaker,
        line: `"Clean trip! Daily takings now ₦${(params.amountNaira ?? 0).toLocaleString()} — remember bank cash once we reach terminal."`,
        urgency: 'info',
      };
  }
}
