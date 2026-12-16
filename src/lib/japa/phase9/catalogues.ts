import type {
  DistrictNotice,
  LaunchReadinessItem,
  WorldCharacterCard,
} from './types';

export const DISTRICT_NOTICES_CATALOGUE: readonly Omit<DistrictNotice, 'acknowledged'>[] = Object.freeze([
  {
    noticeId: 'notice_lagos_evening_salon',
    cityId: 'lagos',
    category: 'culture',
    title: 'Victoria Island Dusk Acoustic Courtyard',
    body: 'Local string and percussion players gather along the east promenade benches each evening after 18:00.',
    postedLabel: 'Lagos Civic Board · Today',
  },
  {
    noticeId: 'notice_london_southbank_walk',
    cityId: 'london',
    category: 'transit',
    title: 'Southbank Pedestrian Priority Hours',
    body: 'Calm crossing speeds along Central Terrace during weekend reading salons and riverfront walks.',
    postedLabel: 'London District Desk · Today',
  },
  {
    noticeId: 'notice_atlanta_beltline_trees',
    cityId: 'atlanta',
    category: 'civic',
    title: 'Midtown Shade Canopy Stewardship',
    body: 'Volunteer planters are cataloguing oak and birch trees along the north avenue; sign up at the Service Board.',
    postedLabel: 'Atlanta Park Stewards · Today',
  },
  {
    noticeId: 'notice_global_corridor_charter',
    cityId: 'global',
    category: 'maintenance',
    title: 'Three-City Corridor Charter & Quiet Accessibility',
    body: 'All Lagos, London, and Atlanta districts support adjustable graphics tiers, high-contrast HUD, and opt-in telemetry.',
    postedLabel: 'JAPA World Operations',
  },
]);

export const WORLD_CHARACTER_CARDS_CATALOGUE: readonly Omit<
  WorldCharacterCard,
  'followed' | 'metCount' | 'lastMetAtIso'
>[] = Object.freeze([
  {
    characterId: 'wc_lagos_folake',
    name: 'Folake Adeyemi',
    cityId: 'lagos',
    roleTitle: 'Architectural Restorer & Courtyard Host',
    districtSpot: 'Victoria Island East Promenade',
    fidelityTier: 'active_district',
    currentGoal: 'Cataloguing sunlit verandah facades across Victoria Island.',
    recentTrajectory: 'Hosted a morning coffee circle with three neighborhood founders.',
  },
  {
    characterId: 'wc_lagos_chidi',
    name: 'Chidi Okafor',
    cityId: 'lagos',
    roleTitle: 'Independent Roaster & Transit Regular',
    districtSpot: 'Corner Café & Espresso Bar',
    fidelityTier: 'same_city_sim',
    currentGoal: 'Testing a new single-origin cold brew menu for weekend guests.',
    recentTrajectory: 'Delivered fresh beans to two studios and updated his venture roster.',
  },
  {
    characterId: 'wc_london_naomi',
    name: 'Naomi Mensah',
    cityId: 'london',
    roleTitle: 'Editorial Curator & Essayist',
    districtSpot: 'Southbank Reading Room',
    fidelityTier: 'same_city_sim',
    currentGoal: 'Compiling a bilingual diaspora anthology across London and Lagos.',
    recentTrajectory: 'Completed a quiet morning writing sprint and scheduled Friday salon.',
  },
  {
    characterId: 'wc_london_callum',
    name: 'Callum Reid',
    cityId: 'london',
    roleTitle: 'Civic Mediator & Urban Planner',
    districtSpot: 'Central Terrace Civic Desk',
    fidelityTier: 'distant_city_sim',
    currentGoal: 'Auditing accessible curb cuts and evening streetlight warmth.',
    recentTrajectory: 'Resolved two neighborhood terrace scheduling accords amicably.',
  },
  {
    characterId: 'wc_atlanta_devon',
    name: 'Devon Brooks',
    cityId: 'atlanta',
    roleTitle: 'Documentary Producer & Studio Founder',
    districtSpot: 'Midtown Media Loft',
    fidelityTier: 'distant_city_sim',
    currentGoal: 'Editing short oral-history portraits of diaspora business owners.',
    recentTrajectory: 'Recorded two community interviews near the BeltLine park benches.',
  },
  {
    characterId: 'wc_atlanta_simone',
    name: 'Simone Baptiste',
    cityId: 'atlanta',
    roleTitle: 'Neighborhood Wellness Coordinator',
    districtSpot: 'Midtown Outdoor Fitness Plaza',
    fidelityTier: 'distant_city_sim',
    currentGoal: 'Leading sunrise stretching and safe-walking circles for newcomers.',
    recentTrajectory: 'Welcomed four first-time arrivals and updated the park notice board.',
  },
]);

export const WORLD_TRAJECTORY_UPDATES: readonly string[] = Object.freeze([
  'Wrapped an afternoon community workshop and shared notes on the district board.',
  'Walked the promenade at golden hour and caught up with neighboring studio regulars.',
  'Updated their independent project milestone while the district moved through dusk.',
  'Checked in at the local café counter and left an open invitation for weekend coffee.',
]);

export const LAUNCH_READINESS_BASELINE: readonly LaunchReadinessItem[] = Object.freeze([
  {
    checkId: 'chk_p0_p1_world',
    phaseRange: 'Phases 0–1',
    label: 'Three-City 3D Living World, Vehicles & Interiors',
    status: 'ready',
    detail: 'Lagos, London, and Atlanta districts with Ara 3D characters/vehicles, enterable rooms, and zero WebGL leaks.',
  },
  {
    checkId: 'chk_p2_p3_life',
    phaseRange: 'Phases 2–3',
    label: 'Daily Life Vitals, Identity, Career & Education Contracts',
    status: 'ready',
    detail: 'Authoritative host ports with optimistic revisions, idempotency replay, and real 3D stations.',
  },
  {
    checkId: 'chk_p4_p6_social',
    phaseRange: 'Phases 4–6',
    label: 'Relationships, JAPA Phone & Soft Favor Ledger',
    status: 'ready',
    detail: '18+ consent-first bonds, private messaging, shared events, and soft Favor reciprocity (zero Coin).',
  },
  {
    checkId: 'chk_p7_p8_ventures_civic',
    phaseRange: 'Phases 7–8',
    label: 'Property, Ventures, Migration, Civic & Permanent Legacy',
    status: 'ready',
    detail: 'Cross-phase eligibility context, non-graphic hearings, confirmPermanent guard, and canonical archive lock.',
  },
  {
    checkId: 'chk_p9_privacy_polish',
    phaseRange: 'Phase 9',
    label: 'Settings, Accessibility, Notices & Opt-In Telemetry',
    status: 'ready',
    detail: 'Graphics/audio/accessibility controls wired live; telemetry strictly opt-in (default OFF).',
  },
]);

export function createStarterNotices(): DistrictNotice[] {
  return DISTRICT_NOTICES_CATALOGUE.map((n) => ({
    ...n,
    acknowledged: false,
  }));
}

export function createStarterWorldCharacters(): WorldCharacterCard[] {
  return WORLD_CHARACTER_CARDS_CATALOGUE.map((c) => ({
    ...c,
    followed: c.characterId === 'wc_lagos_folake',
    metCount: 0,
    lastMetAtIso: null,
  }));
}
