import { test } from 'vitest';
import assert from './vitestAssert';
import {
  computeHeadingSvgDegrees,
  computeMinimapViewport,
  formatCardinalBearing,
  getBoundaryProximity,
  projectWorldToMinimap,
} from './minimapProjection';

const DISTRICT_BOUNDS = { minX: -34, maxX: 34, minZ: -38, maxZ: 38 };

test('district minimap mode frames full district boundaries cleanly with North up and East right', () => {
  const vp = computeMinimapViewport(DISTRICT_BOUNDS, { x: -7.5, z: 16 }, 'district', 188, 14);
  const nw = projectWorldToMinimap(DISTRICT_BOUNDS.minX, DISTRICT_BOUNDS.minZ, vp);
  const se = projectWorldToMinimap(DISTRICT_BOUNDS.maxX, DISTRICT_BOUNDS.maxZ, vp);
  const origin = projectWorldToMinimap(0, 0, vp);

  assert.equal(nw.inBounds, true);
  assert.equal(se.inBounds, true);
  assert.ok(nw.y < se.y, 'North (-Z) must project above South (+Z)');
  assert.ok(nw.x < se.x, 'West (-X) must project left of East (+X)');
  assert.ok(Math.abs(origin.x - 94) < 0.01 && Math.abs(origin.y - 94) < 0.01);
  assert.ok(nw.y >= 13.9 && se.y <= 174.1, 'District perimeter stays within padded frame');
});

test('follow minimap mode keeps player centered and zooms closer than district overview', () => {
  const districtVp = computeMinimapViewport(DISTRICT_BOUNDS, { x: 10, z: -12 }, 'district', 188, 14);
  const followVp = computeMinimapViewport(DISTRICT_BOUNDS, { x: 10, z: -12 }, 'follow', 188, 14);

  assert.ok(followVp.pixelsPerMeter > districtVp.pixelsPerMeter);
  const playerProj = projectWorldToMinimap(10, -12, followVp);
  assert.ok(Math.abs(playerProj.x - 94) < 0.01);
  assert.ok(Math.abs(playerProj.y - 94) < 0.01);

  const vehicleNorth = projectWorldToMinimap(10, -22, followVp);
  assert.ok(vehicleNorth.y < playerProj.y, 'Vehicle north of player appears above player center');
});

test('heading conversion and cardinal bearings align accurately with Three.js Y-up forward vector', () => {
  assert.ok(Math.abs(computeHeadingSvgDegrees(Math.PI) - 0) < 0.01);
  assert.equal(formatCardinalBearing(Math.PI), 'N');

  assert.ok(Math.abs(computeHeadingSvgDegrees(Math.PI / 2) - 90) < 0.01);
  assert.equal(formatCardinalBearing(Math.PI / 2), 'E');

  assert.ok(Math.abs(computeHeadingSvgDegrees(0) - 180) < 0.01);
  assert.equal(formatCardinalBearing(0), 'S');

  assert.ok(Math.abs(computeHeadingSvgDegrees(-Math.PI / 2) - 270) < 0.01);
  assert.equal(formatCardinalBearing(-Math.PI / 2), 'W');
});

test('district boundary proximity highlights approaching edges accurately', () => {
  const center = getBoundaryProximity({ x: 0, z: 0 }, DISTRICT_BOUNDS, 5);
  assert.equal(center.nearBoundary, false);
  assert.equal(center.nearestEdge, 'west');

  const nearNorth = getBoundaryProximity({ x: 2, z: -35.5 }, DISTRICT_BOUNDS, 5);
  assert.equal(nearNorth.nearBoundary, true);
  assert.equal(nearNorth.nearestEdge, 'north');
  assert.equal(nearNorth.distanceMeters, 2.5);

  const nearEast = getBoundaryProximity({ x: 31.2, z: 4 }, DISTRICT_BOUNDS, 5);
  assert.equal(nearEast.nearBoundary, true);
  assert.equal(nearEast.nearestEdge, 'east');
});
