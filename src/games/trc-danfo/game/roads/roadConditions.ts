/**
 * TRC Danfo — Separate Road-Condition & Seasonal Flooding System
 *
 * Represents Lagos road defects not captured by standard navigation maps:
 * - Potholes, damaged surfaces, uneven roads, roadworks
 * - Seasonal flooded roads & temporary flood closures driven by lagosCalendar
 */

import type { LagosCalendarState, RoadConditionDefect, RoadDefectKind } from '../../types';
import { LAGOS_ROAD_EDGES, NODE_MAP } from '../roads/roadGraph';

const DEFECT_MULTIPLIERS: Record<
  RoadDefectKind,
  { speed: number; tyre: number; bounce: number; fuel: number; label: string }
> = {
  pothole: { speed: 0.72, tyre: 1.45, bounce: 1.85, fuel: 1.15, label: 'Deep Potholes' },
  damaged_surface: { speed: 0.65, tyre: 1.6, bounce: 1.65, fuel: 1.22, label: 'Damaged Asphalt' },
  uneven_road: { speed: 0.82, tyre: 1.2, bounce: 1.4, fuel: 1.08, label: 'Uneven Surface' },
  roadworks: { speed: 0.58, tyre: 1.15, bounce: 1.2, fuel: 1.25, label: 'Active Roadworks' },
  flooded_road: { speed: 0.45, tyre: 1.25, bounce: 1.15, fuel: 1.38, label: 'Flooded Road' },
  temp_closure: { speed: 0.0, tyre: 1.0, bounce: 1.0, fuel: 1.0, label: 'Temporary Flood Closure' },
};

export function evaluateRoadConditions(calendar: LagosCalendarState): RoadConditionDefect[] {
  const defects: RoadConditionDefect[] = [];
  const nowIso = new Date().toISOString();

  for (let i = 0; i < LAGOS_ROAD_EDGES.length; i++) {
    const edge = LAGOS_ROAD_EDGES[i];
    const a = NODE_MAP[edge.from];
    const b = NODE_MAP[edge.to];
    if (!a || !b) continue;
    const midX = (a.x + b.x) * 0.5;
    const midZ = (a.z + b.z) * 0.5;

    // 1. Structural road defects based on verified potholeDensity
    if (edge.potholeDensity >= 0.48) {
      const kind: RoadDefectKind = i % 3 === 0 ? 'damaged_surface' : 'pothole';
      const spec = DEFECT_MULTIPLIERS[kind];
      defects.push({
        id: `def_${edge.id}_surface`,
        edgeId: edge.id,
        kind,
        severity: Math.min(1, Number(edge.potholeDensity.toFixed(2))),
        x: midX,
        z: midZ,
        label: `${spec.label} · ${edge.streetName}`,
        source: 'community_report',
        lastUpdatedIso: nowIso,
        speedMultiplier: spec.speed,
        tyreWearMultiplier: spec.tyre,
        suspensionBounceMultiplier: spec.bounce,
        fuelMultiplier: spec.fuel,
      });
    } else if (edge.id === 'edge_maryland_anthony') {
      const spec = DEFECT_MULTIPLIERS.roadworks;
      defects.push({
        id: `def_${edge.id}_works`,
        edgeId: edge.id,
        kind: 'roadworks',
        severity: 0.55,
        x: midX,
        z: midZ,
        label: `${spec.label} · ${edge.streetName}`,
        source: 'official',
        lastUpdatedIso: nowIso,
        speedMultiplier: spec.speed,
        tyreWearMultiplier: spec.tyre,
        suspensionBounceMultiplier: spec.bounce,
        fuelMultiplier: spec.fuel,
      });
    }

    // 2. Dynamic seasonal flooding & drainage overflow closures
    if (edge.floodProne && calendar.drainageOverflowLevel >= 0.52) {
      const closed = calendar.drainageOverflowLevel >= calendar.floodClosureThreshold && edge.roadType === 'street';
      const kind: RoadDefectKind = closed ? 'temp_closure' : 'flooded_road';
      const spec = DEFECT_MULTIPLIERS[kind];
      defects.push({
        id: `def_${edge.id}_flood`,
        edgeId: edge.id,
        kind,
        severity: calendar.drainageOverflowLevel,
        x: midX,
        z: midZ,
        label: `${spec.label} · ${calendar.seasonLabel}`,
        source: 'simulated_seasonal',
        lastUpdatedIso: nowIso,
        speedMultiplier: spec.speed,
        tyreWearMultiplier: spec.tyre,
        suspensionBounceMultiplier: spec.bounce,
        fuelMultiplier: spec.fuel,
      });
    }
  }

  return defects;
}

export function getEdgeConditionImpact(
  edgeId: string,
  defects: RoadConditionDefect[],
): {
  speedMultiplier: number;
  tyreWearMultiplier: number;
  suspensionBounceMultiplier: number;
  fuelMultiplier: number;
  isClosed: boolean;
  label: string | null;
} {
  let speedMultiplier = 1;
  let tyreWearMultiplier = 1;
  let suspensionBounceMultiplier = 1;
  let fuelMultiplier = 1;
  let isClosed = false;
  let label: string | null = null;

  for (const d of defects) {
    if (d.edgeId !== edgeId) continue;
    speedMultiplier = Math.min(speedMultiplier, d.speedMultiplier);
    tyreWearMultiplier = Math.max(tyreWearMultiplier, d.tyreWearMultiplier);
    suspensionBounceMultiplier = Math.max(suspensionBounceMultiplier, d.suspensionBounceMultiplier);
    fuelMultiplier = Math.max(fuelMultiplier, d.fuelMultiplier);
    if (d.kind === 'temp_closure') isClosed = true;
    label = d.label;
  }

  return { speedMultiplier, tyreWearMultiplier, suspensionBounceMultiplier, fuelMultiplier, isClosed, label };
}
