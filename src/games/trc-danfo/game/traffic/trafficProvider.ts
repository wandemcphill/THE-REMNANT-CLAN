/**
 * TRC Danfo — Honest Traffic Provider Layer (LIVE / HISTORICAL / SIMULATED)
 *
 * - Never labels simulated data as LIVE or HISTORICAL.
 * - Supports optional TomTom Flow adapter when TOMTOM_API_KEY is configured on a server route.
 * - Waze for Cities requires a municipal/partner agreement (no public self-serve key).
 * - Google Maps data is NOT blended into our custom Three.js map due to ToS restrictions.
 * - Default active provider is SIMULATED Lagos diurnal traffic matched to the real V9 road graph.
 */

import type { TrafficSegmentStatus, TrafficSourceKind, WeatherType } from '../../types';
import { LAGOS_ROAD_EDGES } from '../roads/roadGraph';

export interface TrafficFeedSnapshot {
  source: TrafficSourceKind;
  providerName: string;
  fetchedAtIso: string; // Real wall-clock timestamp (separate from simulated game clock!)
  segments: Record<string, TrafficSegmentStatus>;
  notes: string;
}

export const TRAFFIC_PROVIDER_AUDIT = [
  {
    provider: 'TRC Simulated Lagos Traffic',
    status: 'ACTIVE' as const,
    sourceKind: 'SIMULATED' as TrafficSourceKind,
    notes: 'Exact match to V9 road graph; diurnal rush hours, rain slowdown, zero external cost/latency.',
  },
  {
    provider: 'TomTom Traffic Flow / Routing API',
    status: 'KEY_REQUIRED' as const,
    sourceKind: 'HISTORICAL' as TrafficSourceKind,
    notes: 'Supports Lagos REST flowSegmentData & historical stats once TOMTOM_API_KEY is configured server-side.',
  },
  {
    provider: 'Mapbox Traffic Vector / Matrix',
    status: 'KEY_REQUIRED' as const,
    sourceKind: 'LIVE' as TrafficSourceKind,
    notes: 'WebGL-compatible routing & attribution once NEXT_PUBLIC_MAPBOX_TOKEN is configured.',
  },
  {
    provider: 'Waze for Cities',
    status: 'PARTNERSHIP_REQUIRED' as const,
    sourceKind: 'LIVE' as TrafficSourceKind,
    notes: 'Requires approved municipal/partner data-sharing agreement (no self-serve API key).',
  },
  {
    provider: 'Google Maps Platform',
    status: 'RESTRICTED_TOS' as const,
    sourceKind: 'LIVE' as TrafficSourceKind,
    notes: 'Terms prohibit extracting/blending Google map data with custom Three.js maps.',
  },
] as const;

export function buildSimulatedTrafficFeed(params: {
  rushHourMultiplier: number;
  weather: WeatherType;
  seed?: number;
}): TrafficFeedSnapshot {
  const { rushHourMultiplier, weather, seed = 1 } = params;
  const rainPenalty = weather === 'heavy_rain' ? 0.24 : weather === 'light_rain' ? 0.12 : 0;
  const fetchedAtIso = new Date().toISOString();
  const segments: Record<string, TrafficSegmentStatus> = {};

  for (let i = 0; i < LAGOS_ROAD_EDGES.length; i++) {
    const edge = LAGOS_ROAD_EDGES[i];
    const wave = Math.sin(seed * 2.13 + i * 1.47) * 0.08;
    const congestion = Math.max(
      0.08,
      Math.min(0.96, Number((edge.baseTraffic * rushHourMultiplier + rainPenalty + wave).toFixed(2))),
    );
    const avgSpeedKmh = Math.max(
      8,
      Math.round(edge.speedLimitKmh * (1 - congestion * 0.62)),
    );
    segments[edge.id] = {
      edgeId: edge.id,
      congestion,
      avgSpeedKmh,
      source: 'SIMULATED',
      fetchedAtIso,
      incidentNote:
        congestion >= 0.8
          ? 'Heavy go-slow congestion'
          : congestion >= 0.62
            ? 'Slow-moving queue'
            : undefined,
    };
  }

  return {
    source: 'SIMULATED',
    providerName: 'TRC Lagos Diurnal Traffic Model',
    fetchedAtIso,
    segments,
    notes: 'Simulated traffic data — no external TomTom/Mapbox/Waze API keys configured in .env.local.',
  };
}
