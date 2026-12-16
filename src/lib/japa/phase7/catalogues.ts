import type { CityId } from '@/games/japa/studio/contracts/types';
import type {
  JurisdictionRuleDef,
  PropertyListingDef,
  RemittanceChannelDef,
  VentureBlueprintDef,
} from './types';

export const PROPERTY_CATALOGUE: readonly PropertyListingDef[] = Object.freeze([
  {
    propertyId: 'prop_lagos_vi_studio',
    cityId: 'lagos',
    name: 'Victoria Island Courtyard Studio',
    districtLabel: 'Victoria Island, Lagos',
    kind: 'studio_lease',
    description: 'Sunlit corner studio steps from the promenade with backup solar inverter and quiet work alcove.',
    leaseEquityCost: 6,
    acquireEquityCost: 20,
    minCareerStanding: 0,
    minFavorBalance: 4,
    comfortRating: 78,
  },
  {
    propertyId: 'prop_lagos_lekki_atelier',
    cityId: 'lagos',
    name: 'Lekki Design & Media Atelier',
    districtLabel: 'Victoria Island East, Lagos',
    kind: 'work_atelier',
    description: 'Mixed-use ground floor studio space suited for creative collaboration and local resident workshops.',
    leaseEquityCost: 10,
    acquireEquityCost: 28,
    minCareerStanding: 15,
    minFavorBalance: 8,
    comfortRating: 88,
  },
  {
    propertyId: 'prop_london_southbank_loft',
    cityId: 'london',
    name: 'Southbank Brick Walk-Up Loft',
    districtLabel: 'Southbank, London',
    kind: 'loft_residence',
    description: 'Warm timber-beam flat overlooking the central avenue with acoustic glazing and study nook.',
    leaseEquityCost: 8,
    acquireEquityCost: 24,
    minCareerStanding: 10,
    minFavorBalance: 6,
    comfortRating: 82,
  },
  {
    propertyId: 'prop_london_clerkenwell_townhouse',
    cityId: 'london',
    name: 'Clerkenwell Georgian Residence',
    districtLabel: 'Central Terrace, London',
    kind: 'townhouse',
    description: 'Restored multi-level residence with courtyard garden and guest reception room.',
    leaseEquityCost: 14,
    acquireEquityCost: 34,
    minCareerStanding: 25,
    minFavorBalance: 10,
    comfortRating: 92,
  },
  {
    propertyId: 'prop_atlanta_midtown_studio',
    cityId: 'atlanta',
    name: 'Midtown BeltLine Terrace Flat',
    districtLabel: 'Midtown, Atlanta',
    kind: 'studio_lease',
    description: 'Bright modern apartment shaded by red oaks with quick pedestrian access to studios and parks.',
    leaseEquityCost: 7,
    acquireEquityCost: 22,
    minCareerStanding: 5,
    minFavorBalance: 5,
    comfortRating: 84,
  },
  {
    propertyId: 'prop_atlanta_inman_atelier',
    cityId: 'atlanta',
    name: 'Inman Park Community Studio',
    districtLabel: 'Midtown South, Atlanta',
    kind: 'work_atelier',
    description: 'Open-plan studio loft designed for independent founders, podcasts, and neighborhood showcases.',
    leaseEquityCost: 12,
    acquireEquityCost: 30,
    minCareerStanding: 20,
    minFavorBalance: 8,
    comfortRating: 90,
  },
]);

export const VENTURE_CATALOGUE: readonly VentureBlueprintDef[] = Object.freeze([
  {
    ventureId: 'vent_lagos_roastery',
    cityId: 'lagos',
    name: 'Eko Heritage Coffee & Pastry Bar',
    category: 'hospitality',
    description: 'Neighborhood espresso counter pairing West African single-origin roasts with warm pastries.',
    launchEquityCost: 8,
    minCareerStanding: 0,
    requiredCredentialIds: [],
    minFavorBalance: 4,
    cycleEquityYield: 5,
    cycleSupportYield: 3,
  },
  {
    ventureId: 'vent_lagos_civic_studio',
    cityId: 'lagos',
    name: 'Marina Digital Craft Collective',
    category: 'civic_tech',
    description: 'Product design and neighborhood mapping collective partnering with local institutions.',
    launchEquityCost: 12,
    minCareerStanding: 20,
    requiredCredentialIds: [],
    minFavorBalance: 8,
    cycleEquityYield: 8,
    cycleSupportYield: 4,
  },
  {
    ventureId: 'vent_london_bookshop',
    cityId: 'london',
    name: 'Thames Diaspora Press & Reading Room',
    category: 'community_retail',
    description: 'Independent bookstore and evening salon celebrating African, British, and Atlantic authors.',
    launchEquityCost: 9,
    minCareerStanding: 10,
    requiredCredentialIds: [],
    minFavorBalance: 6,
    cycleEquityYield: 6,
    cycleSupportYield: 3,
  },
  {
    ventureId: 'vent_london_sound_lab',
    cityId: 'london',
    name: 'Southbank Acoustic & Broadcast Lab',
    category: 'creative_studio',
    description: 'Compact audio production studio serving independent storytellers and cultural podcasts.',
    launchEquityCost: 13,
    minCareerStanding: 22,
    requiredCredentialIds: [],
    minFavorBalance: 8,
    cycleEquityYield: 8,
    cycleSupportYield: 5,
  },
  {
    ventureId: 'vent_atlanta_mobility_hub',
    cityId: 'atlanta',
    name: 'Peachtree Last-Mile Couriers',
    category: 'logistics',
    description: 'Clean-energy neighborhood courier cooperative connecting local makers with district households.',
    launchEquityCost: 8,
    minCareerStanding: 5,
    requiredCredentialIds: [],
    minFavorBalance: 5,
    cycleEquityYield: 6,
    cycleSupportYield: 4,
  },
  {
    ventureId: 'vent_atlanta_film_house',
    cityId: 'atlanta',
    name: 'Midtown Independent Story House',
    category: 'creative_studio',
    description: 'Production collective developing documentary shorts and diaspora heritage showcases.',
    launchEquityCost: 12,
    minCareerStanding: 18,
    requiredCredentialIds: [],
    minFavorBalance: 8,
    cycleEquityYield: 8,
    cycleSupportYield: 4,
  },
]);

export const JURISDICTION_PROFILES: Readonly<Record<CityId, JurisdictionRuleDef>> = Object.freeze({
  lagos: {
    cityId: 'lagos',
    jurisdictionName: 'Lagos District Registry',
    regionLabel: 'West Africa Hub',
    permitTrackName: 'Returnee & Local Founder Residency',
    minCareerStanding: 0,
    minFavorBalance: 4,
    recommendedCredentialIds: [],
    filingEquityCost: 4,
    summary: 'Open residency track for home-city founders, creative professionals, and diaspora returnees.',
    simulationNotice: 'Simulation travel & residency rules for gameplay only — not real-world legal or immigration advice.',
  },
  london: {
    cityId: 'london',
    jurisdictionName: 'London Civic Mobility Desk',
    regionLabel: 'United Kingdom Hub',
    permitTrackName: 'Skilled Talent & Cultural Exchange Permit',
    minCareerStanding: 12,
    minFavorBalance: 6,
    recommendedCredentialIds: [],
    filingEquityCost: 6,
    summary: 'Requires established career standing and community goodwill references to settle and open ventures.',
    simulationNotice: 'Simulation travel & residency rules for gameplay only — not real-world legal or immigration advice.',
  },
  atlanta: {
    cityId: 'atlanta',
    jurisdictionName: 'Atlanta Metro Relocation Portal',
    regionLabel: 'United States Hub',
    permitTrackName: 'Creative Enterprise & Specialist Residency',
    minCareerStanding: 12,
    minFavorBalance: 6,
    recommendedCredentialIds: [],
    filingEquityCost: 6,
    summary: 'Designed for independent founders, researchers, and civic contributors relocating across corridors.',
    simulationNotice: 'Simulation travel & residency rules for gameplay only — not real-world legal or immigration advice.',
  },
  tokyo: {
    cityId: 'tokyo',
    jurisdictionName: 'Tokyo East Bay Cultural Registry (Planned)',
    regionLabel: 'East Asia Expansion Hub',
    permitTrackName: 'Future District Cultural Exchange Track',
    minCareerStanding: 18,
    minFavorBalance: 8,
    recommendedCredentialIds: [],
    filingEquityCost: 8,
    summary: 'Upcoming expansion corridor for design craft, transit engineering, and global cultural exchange.',
    simulationNotice: 'Simulation travel & residency rules for gameplay only — not real-world legal or immigration advice.',
  },
});

export const REMITTANCE_CHANNELS: readonly RemittanceChannelDef[] = Object.freeze([
  {
    channelId: 'remit_family_support',
    label: 'Household Care Package',
    originCityId: 'global',
    destinationLabel: 'Extended Family Household',
    supportUnitsCost: 3,
    description: 'Send non-monetary household Support Units to sustain relatives and celebrate milestones back home.',
  },
  {
    channelId: 'remit_youth_library',
    label: 'District Reading Room Endowment',
    originCityId: 'global',
    destinationLabel: 'Home District Community Library',
    supportUnitsCost: 5,
    description: 'Contribute Support Units toward books, study lamps, and quiet workspace access.',
  },
  {
    channelId: 'remit_elder_wellness',
    label: 'Elder Wellness & Mobility Fund',
    originCityId: 'global',
    destinationLabel: 'Neighborhood Elder Cooperative',
    supportUnitsCost: 4,
    description: 'Support routine home visits, transport assistance, and neighborhood wellness clinics.',
  },
]);

export function listPropertiesForCity(cityId: CityId): PropertyListingDef[] {
  return PROPERTY_CATALOGUE.filter((p) => p.cityId === cityId);
}

export function listVenturesForCity(cityId: CityId): VentureBlueprintDef[] {
  return VENTURE_CATALOGUE.filter((v) => v.cityId === cityId);
}

export function getPropertyById(propertyId: string): PropertyListingDef | undefined {
  return PROPERTY_CATALOGUE.find((p) => p.propertyId === propertyId);
}

export function getVentureById(ventureId: string): VentureBlueprintDef | undefined {
  return VENTURE_CATALOGUE.find((v) => v.ventureId === ventureId);
}

export function getRemittanceChannelById(channelId: string): RemittanceChannelDef | undefined {
  return REMITTANCE_CHANNELS.find((c) => c.channelId === channelId);
}
