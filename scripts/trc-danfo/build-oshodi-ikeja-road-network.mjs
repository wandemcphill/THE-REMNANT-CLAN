/**
 * TRC Danfo — Reproducible Oshodi–Ikeja Expanded Real OSM Road Network Compiler
 *
 * Reads ONLY read-only local geodata:
 *   - C:\TRC-DANFO-Geodata\prepared\layers\roads.geojson (10,072 real OSM ways)
 *   - C:\TRC-DANFO-Geodata\prepared\layers\transport.geojson (132 real OSM stops)
 *   - public/assets/world/oshodi_v9/oshodi_v9_lanes.json (protected V9 origin & core)
 *
 * Writes separately versioned asset (NEVER modifies V9 files!):
 *   - public/assets/world/oshodi_v10_expanded/oshodi_ikeja_lanes_v2.json
 *
 * Uses exact WGS84 (EPSG:4326) -> UTM Zone 31N (EPSG:32631) Transverse Mercator projection
 * matching `localOriginUtm = [538848.912, 724818.808]`.
 * Zero fabricated roads: every expanded way comes straight from real OpenStreetMap data.
 */

import fs from 'node:fs';
import path from 'node:path';

const REPO = path.resolve(process.cwd());
const V9_PATH = path.join(REPO, 'public/assets/world/oshodi_v9/oshodi_v9_lanes.json');
const ROADS_GEOJSON = 'C:\\TRC-DANFO-Geodata\\prepared\\layers\\roads.geojson';
const TRANSPORT_GEOJSON = 'C:\\TRC-DANFO-Geodata\\prepared\\layers\\transport.geojson';
const OUT_DIR = path.join(REPO, 'public/assets/world/oshodi_v10_expanded');
const OUT_PATH = path.join(OUT_DIR, 'oshodi_ikeja_lanes_v2.json');

const CROP_RADIUS_M = 1000; // 2km x 2km = 4.0 km^2 real Oshodi–Bolade–Mafoluku–Anthony–Ladipo corridor
const DRIVABLE_CLASSES = new Set([
  'motorway',
  'motorway_link',
  'trunk',
  'trunk_link',
  'primary',
  'primary_link',
  'secondary',
  'secondary_link',
  'tertiary',
  'tertiary_link',
  'residential',
  'service',
  'unclassified',
  'living_street',
  'busway',
]);

// WGS84 -> UTM Zone 31N (central meridian 3 deg E, k0 = 0.9996)
function lonLatToUtm31N(lonDeg, latDeg) {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const e2 = 2 * f - f * f;
  const ePrime2 = e2 / (1 - e2);
  const k0 = 0.9996;
  const lon0 = (3.0 * Math.PI) / 180; // UTM Zone 31N
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;

  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const tanLat = Math.tan(lat);

  const N = a / Math.sqrt(1 - e2 * sinLat * sinLat);
  const T = tanLat * tanLat;
  const C = ePrime2 * cosLat * cosLat;
  const A = cosLat * (lon - lon0);

  const e4 = e2 * e2;
  const e6 = e4 * e2;
  const M =
    a *
    ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * lat -
      ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * lat) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * lat) -
      ((35 * e6) / 3072) * Math.sin(6 * lat));

  const easting =
    k0 *
      N *
      (A +
        ((1 - T + C) * Math.pow(A, 3)) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * ePrime2) * Math.pow(A, 5)) / 120) +
    500000.0;

  const northing =
    k0 *
    (M +
      N *
        tanLat *
        ((A * A) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * ePrime2) * Math.pow(A, 6)) / 720));

  return [easting, northing];
}

function defaultLaneMeta(roadClass, tags) {
  const oneWay =
    tags.oneway === 'yes' ||
    tags.oneway === '1' ||
    tags.junction === 'roundabout' ||
    roadClass === 'motorway' ||
    roadClass === 'motorway_link';
  const parsedLanes = Number(tags.lanes);
  let laneCount = Number.isFinite(parsedLanes) && parsedLanes >= 1 ? Math.min(6, Math.round(parsedLanes)) : 0;
  let laneWidthM = 3.25;
  let speedLimitKmh = 40;
  let sidewalkWidthM = 1.8;

  switch (roadClass) {
    case 'motorway':
    case 'trunk':
      if (!laneCount) laneCount = oneWay ? 3 : 4;
      laneWidthM = 3.5;
      speedLimitKmh = 70;
      sidewalkWidthM = 2.6;
      break;
    case 'motorway_link':
    case 'trunk_link':
      if (!laneCount) laneCount = 2;
      laneWidthM = 3.35;
      speedLimitKmh = 50;
      sidewalkWidthM = 1.8;
      break;
    case 'primary':
    case 'primary_link':
    case 'busway':
      if (!laneCount) laneCount = oneWay ? 2 : 4;
      laneWidthM = 3.3;
      speedLimitKmh = 55;
      sidewalkWidthM = 2.2;
      break;
    case 'secondary':
    case 'secondary_link':
    case 'tertiary':
    case 'tertiary_link':
      if (!laneCount) laneCount = 2;
      laneWidthM = 3.25;
      speedLimitKmh = 45;
      sidewalkWidthM = 2.0;
      break;
    default:
      if (!laneCount) laneCount = 2;
      laneWidthM = 2.8;
      speedLimitKmh = 30;
      sidewalkWidthM = 1.5;
  }

  const widthM = Number((laneCount * laneWidthM).toFixed(2));
  const laneCentresM = Array.from({ length: laneCount }, (_, i) =>
    Number((-widthM * 0.5 + (i + 0.5) * laneWidthM).toFixed(2)),
  );
  const parsedMax = Number(String(tags.maxspeed || '').replace(/[^0-9.]/g, ''));
  if (Number.isFinite(parsedMax) && parsedMax >= 15 && parsedMax <= 120) {
    speedLimitKmh = Math.round(parsedMax);
  }
  const hasMedian = !oneWay && laneCount >= 4 && widthM >= 12;
  return {
    oneWay,
    laneCount,
    laneWidthM,
    laneCentresM,
    widthM,
    hasMedian,
    sidewalkWidthM,
    speedLimitKmh,
  };
}

function polylineLengthM(pts) {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  }
  return len;
}

function nodeKey(pt) {
  // 2m spatial snap for clean junction topology matching
  return `${Math.round(pt[0] / 2) * 2}_${Math.round(pt[1] / 2) * 2}`;
}

function main() {
  const v9 = JSON.parse(fs.readFileSync(V9_PATH, 'utf8'));
  const [originE, originN] = v9.localOriginUtm;
  const toLocal = (lon, lat) => {
    const [e, n] = lonLatToUtm31N(lon, lat);
    return [Number((e - originE).toFixed(2)), Number((-(n - originN)).toFixed(2))];
  };

  // Start with ALL 152 protected V9 core segments verbatim (zero regression inside Oshodi core!)
  const segments = v9.segments.map((s) => ({
    ...s,
    dataSource: 'v9_core_epsg32631',
    isRoundabout: false,
    measuredLengthM: Number(polylineLengthM(s.points).toFixed(2)),
  }));

  // Track spatial bounding area covered by V9 core so we only append NEW real OSM ways outside
  const v9SegPoints = [];
  for (const s of v9.segments) {
    for (const p of s.points) v9SegPoints.push(p);
  }
  const nearExistingV9 = (x, z, tolM = 12) => {
    const t2 = tolM * tolM;
    for (let i = 0; i < v9SegPoints.length; i++) {
      const dx = x - v9SegPoints[i][0];
      const dz = z - v9SegPoints[i][1];
      if (dx * dx + dz * dz <= t2) return true;
    }
    return false;
  };

  const rawRoads = JSON.parse(fs.readFileSync(ROADS_GEOJSON, 'utf8'));
  let osmAddedCount = 0;
  let roundaboutCount = 0;
  const classCounts = {};
  const classLengthM = {};

  for (const feat of rawRoads.features) {
    const props = feat.properties || {};
    const hw = String(props.highway || '');
    if (!DRIVABLE_CLASSES.has(hw)) continue;
    const geom = feat.geometry;
    if (!geom || geom.type !== 'LineString' || !Array.isArray(geom.coordinates) || geom.coordinates.length < 2) {
      continue;
    }

    const projected = geom.coordinates.map(([lon, lat]) => toLocal(lon, lat));
    // Clip to corridor bounding square +-CROP_RADIUS_M
    const insidePts = [];
    for (const p of projected) {
      if (Math.abs(p[0]) <= CROP_RADIUS_M && Math.abs(p[1]) <= CROP_RADIUS_M) {
        insidePts.push(p);
      } else if (insidePts.length >= 2) {
        break;
      }
    }
    if (insidePts.length < 2) continue;

    // Skip ways completely duplicated inside the V9 core footprint
    const allInsideV9 =
      insidePts.length <= 4
        ? insidePts.every(([x, z]) => nearExistingV9(x, z, 11))
        : nearExistingV9(insidePts[0][0], insidePts[0][1], 10) &&
          nearExistingV9(insidePts[Math.floor(insidePts.length / 2)][0], insidePts[Math.floor(insidePts.length / 2)][1], 10) &&
          nearExistingV9(insidePts[insidePts.length - 1][0], insidePts[insidePts.length - 1][1], 10);
    if (allInsideV9) continue;

    const lengthM = polylineLengthM(insidePts);
    if (lengthM < 12) continue;

    const meta = defaultLaneMeta(hw, props);
    const isBridge = props.bridge === 'yes' || Number(props.layer) > 0;
    const isTunnel = props.tunnel === 'yes' || Number(props.layer) < 0;
    const isRoundabout = props.junction === 'roundabout';
    if (isRoundabout) roundaboutCount += 1;

    const id = `osm_${props['@id'] || osmAddedCount}`;
    const name = props.name || `${hw.replace(/_/g, ' ')} (${id})`;
    const seg = {
      id,
      name,
      roadClass: hw,
      oneWay: meta.oneWay,
      laneCount: meta.laneCount,
      laneWidthM: meta.laneWidthM,
      laneCentresM: meta.laneCentresM,
      widthM: meta.widthM,
      hasMedian: meta.hasMedian,
      sidewalkWidthM: meta.sidewalkWidthM,
      speedLimitKmh: meta.speedLimitKmh,
      elevationY: isBridge ? 6.2 : 0,
      isFlyover: isBridge,
      isUnderpass: isTunnel,
      isRoundabout,
      surfaceTag: props.surface || 'unknown',
      fromNode: nodeKey(insidePts[0]),
      toNode: nodeKey(insidePts[insidePts.length - 1]),
      points: insidePts,
      connectedTo: [],
      connectedFrom: [],
      dataSource: 'osm_roads_geojson',
      measuredLengthM: Number(lengthM.toFixed(2)),
    };
    segments.push(seg);
    osmAddedCount += 1;
  }

  // Cap secondary residential/service density beyond 700m if huge so mobile bundle stays fast
  // Prioritize arterial, trunk, motorway, primary, secondary, tertiary, busway, roundabouts first
  const priority = (s) => {
    if (s.dataSource === 'v9_core_epsg32631') return 0;
    if (['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'busway'].includes(s.roadClass)) return 1;
    if (['secondary', 'secondary_link', 'tertiary', 'tertiary_link'].includes(s.roadClass) || s.isRoundabout) return 2;
    return 3;
  };
  const ordered = segments.sort((a, b) => priority(a) - priority(b));
  const selected = [];
  let residentialOutsideCore = 0;
  for (const s of ordered) {
    if (priority(s) === 3) {
      const mx = (s.points[0][0] + s.points[s.points.length - 1][0]) * 0.5;
      const mz = (s.points[0][1] + s.points[s.points.length - 1][1]) * 0.5;
      if (Math.hypot(mx, mz) > 780 && residentialOutsideCore >= 220) continue;
      if (residentialOutsideCore >= 320) continue;
      residentialOutsideCore += 1;
    }
    selected.push(s);
  }

  // Recompute clean junction connectivity graph across the entire combined network
  const outByNode = new Map();
  const inByNode = new Map();
  const touchByNode = new Map();
  for (const s of selected) {
    const f = s.fromNode || nodeKey(s.points[0]);
    const t = s.toNode || nodeKey(s.points[s.points.length - 1]);
    s.fromNode = f;
    s.toNode = t;
    if (!touchByNode.has(f)) touchByNode.set(f, new Set());
    if (!touchByNode.has(t)) touchByNode.set(t, new Set());
    touchByNode.get(f).add(s.id);
    touchByNode.get(t).add(s.id);
    if (!outByNode.has(f)) outByNode.set(f, []);
    outByNode.get(f).push(s.id);
    if (!inByNode.has(t)) inByNode.set(t, []);
    inByNode.get(t).push(s.id);
  }
  for (const s of selected) {
    s.connectedTo = [...new Set([...(outByNode.get(s.toNode) || []), ...(!s.oneWay ? inByNode.get(s.toNode) || [] : [])])].filter((id) => id !== s.id);
    s.connectedFrom = [...new Set([...(inByNode.get(s.fromNode) || []), ...(!s.oneWay ? outByNode.get(s.fromNode) || [] : [])])].filter((id) => id !== s.id);
    classCounts[s.roadClass] = (classCounts[s.roadClass] || 0) + 1;
    classLengthM[s.roadClass] = Number(((classLengthM[s.roadClass] || 0) + s.measuredLengthM).toFixed(1));
  }

  const junctions = [];
  for (const [k, edgeSet] of touchByNode.entries()) {
    if (edgeSet.size < 2) continue;
    const [kx, kz] = k.split('_').map(Number);
    junctions.push({
      id: `jct_${k}`,
      x: kx,
      z: kz,
      degree: edgeSet.size,
      connectedEdges: [...edgeSet],
    });
  }

  // Real OSM bus stops & transport nodes inside crop radius
  const rawTransport = JSON.parse(fs.readFileSync(TRANSPORT_GEOJSON, 'utf8'));
  const busStops = [];
  for (const feat of rawTransport.features) {
    const geom = feat.geometry;
    if (!geom || geom.type !== 'Point') continue;
    const [x, z] = toLocal(geom.coordinates[0], geom.coordinates[1]);
    if (Math.abs(x) > CROP_RADIUS_M || Math.abs(z) > CROP_RADIUS_M) continue;
    const props = feat.properties || {};
    busStops.push({
      id: `osm_stop_${props['@id'] || busStops.length}`,
      name: props.name || 'Lagos Bus Stop',
      kind: props.highway || props.public_transport || 'bus_stop',
      x,
      z,
      dataSource: 'osm_transport_geojson',
    });
  }

  const totalMeasuredKm = Number(
    (selected.reduce((sum, s) => sum + (s.measuredLengthM || 0), 0) / 1000).toFixed(2),
  );
  const v9Count = selected.filter((s) => s.dataSource === 'v9_core_epsg32631').length;
  const osmCount = selected.length - v9Count;

  const output = {
    version: 'v10_expanded_r1',
    crs: v9.crs,
    localOriginUtm: v9.localOriginUtm,
    source: 'oshodi_core_road_graph_v3.json + prepared/layers/roads.geojson (OSM EPSG:32631)',
    cropRadiusM: CROP_RADIUS_M,
    segmentCount: selected.length,
    junctionCount: junctions.length,
    crossingCount: (v9.crossings || []).length,
    busStopCount: busStops.length,
    provenance: {
      distanceMethod: 'MEASURED_EPSG_32631_POLYLINE_LENGTH',
      totalMeasuredRoadKm: totalMeasuredKm,
      v9CoreSegmentsPreserved: v9Count,
      osmAddedSegments: osmCount,
      roundaboutSegments: roundaboutCount,
      classCounts,
      classLengthM,
      note: 'Every expanded segment is derived from real OpenStreetMap ways inside C:\\TRC-DANFO-Geodata\\prepared\\layers\\roads.geojson. Zero fabricated streets.',
    },
    segments: selected,
    junctions,
    crossings: v9.crossings || [],
    busStops,
    sidewalkZones: v9.sidewalkZones || [],
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(output));
  console.log(
    JSON.stringify(
      {
        outPath: OUT_PATH,
        bytes: fs.statSync(OUT_PATH).size,
        segmentCount: output.segmentCount,
        v9CoreSegmentsPreserved: v9Count,
        osmAddedSegments: osmCount,
        junctionCount: output.junctionCount,
        busStopCount: output.busStopCount,
        roundaboutSegments: roundaboutCount,
        totalMeasuredRoadKm: totalMeasuredKm,
        classCounts,
      },
      null,
      2,
    ),
  );
}

main();
