import type { CityId } from '@/games/japa/studio/contracts/types';
import type {
  CivicCaseDef,
  CommunityServiceDef,
  LifeStage,
  SafetyCourseDef,
} from './types';

export const LIFE_STAGE_LABELS: Readonly<Record<LifeStage, string>> = Object.freeze({
  young_adult: 'Young Adult',
  established_adult: 'Established Adult',
  midlife: 'Midlife',
  elder: 'Elder',
  retired: 'Retired',
  deceased: 'Canonical Legacy',
});

export const LIVING_LIFE_STAGE_SEQUENCE: readonly {
  stage: Exclude<LifeStage, 'retired' | 'deceased'>;
  minAge: number;
}[] = Object.freeze([
  { stage: 'young_adult', minAge: 24 },
  { stage: 'established_adult', minAge: 34 },
  { stage: 'midlife', minAge: 48 },
  { stage: 'elder', minAge: 65 },
]);

export const CIVIC_CASES_CATALOGUE: readonly CivicCaseDef[] = Object.freeze([
  {
    caseTemplateId: 'case_courtyard_hours',
    cityScope: 'global',
    title: 'Courtyard Quiet Hours Mediation',
    category: 'mediation',
    summary:
      'Neighbors requested a calm administrative mediation regarding late-evening studio hours and shared walkway access.',
    recommendedServiceHours: 2,
    standingAwardOnResolution: 6,
  },
  {
    caseTemplateId: 'case_vendor_signage_audit',
    cityScope: 'global',
    title: 'District Signage & Permit Review',
    category: 'permit_audit',
    summary:
      'Routine municipal inspection verifying sidewalk display clearance and accessibility ramps outside local ventures.',
    recommendedServiceHours: 3,
    standingAwardOnResolution: 8,
  },
  {
    caseTemplateId: 'case_shared_hall_accord',
    cityScope: 'global',
    title: 'Community Hall Scheduling Accord',
    category: 'neighborhood_accord',
    summary:
      'Civic panel hearing to coordinate fair weekend booking rotations between cultural salons and study groups.',
    recommendedServiceHours: 2,
    standingAwardOnResolution: 7,
  },
]);

export const COMMUNITY_SERVICE_CATALOGUE: readonly CommunityServiceDef[] = Object.freeze([
  {
    serviceId: 'svc_promenade_greenery',
    cityScope: 'global',
    title: 'Promenade Planter & Tree Care',
    venueLabel: 'Central Avenue Planters',
    description: 'Water street planters, tidy litter bins, and restore public seating plaques with district stewards.',
    hoursCredited: 2,
    civicStandingGain: 6,
  },
  {
    serviceId: 'svc_reading_room_hosting',
    cityScope: 'global',
    title: 'Neighborhood Reading Room Desk',
    venueLabel: 'District Community Library',
    description: 'Catalog donated books and welcome newcomers looking for local transit and study guides.',
    hoursCredited: 3,
    civicStandingGain: 8,
  },
  {
    serviceId: 'svc_elder_wayfinding',
    cityScope: 'global',
    title: 'Accessible Crosswalk & Transit Guide',
    venueLabel: 'Transit Stop Plaza',
    description: 'Assist elders and visiting residents with safe crossings, bus routes, and clear district signage.',
    hoursCredited: 2,
    civicStandingGain: 7,
  },
]);

/**
 * Lawful personal safety & preparedness workshops ONLY.
 * Strictly zero weapon guidance or violent content.
 */
export const SAFETY_COURSES_CATALOGUE: readonly SafetyCourseDef[] = Object.freeze([
  {
    courseId: 'safe_urban_awareness',
    title: 'Urban Situational Awareness & Safe Transit',
    category: 'situational_awareness',
    description:
      'Practical habits for well-lit evening routes, trusted check-in buddies, and calm awareness in busy hubs.',
    preparednessGain: 18,
  },
  {
    courseId: 'safe_emergency_first_aid',
    title: 'Community Emergency Readiness & First Aid Basics',
    category: 'emergency_readiness',
    description:
      'Preparedness kit checklists, calling local emergency services calmly, and supporting neighbors during outages.',
    preparednessGain: 22,
  },
  {
    courseId: 'safe_lawful_deescalation',
    title: 'Lawful Boundaries & Verbal De-Escalation',
    category: 'lawful_boundaries',
    description:
      'Non-violent communication frameworks, clear personal boundaries, and documenting civic incidents properly.',
    preparednessGain: 20,
  },
]);

export function listCivicCasesForCity(cityId: CityId): CivicCaseDef[] {
  return CIVIC_CASES_CATALOGUE.filter((c) => c.cityScope === 'global' || c.cityScope === cityId);
}

export function listCommunityServicesForCity(cityId: CityId): CommunityServiceDef[] {
  return COMMUNITY_SERVICE_CATALOGUE.filter((s) => s.cityScope === 'global' || s.cityScope === cityId);
}

export function getCivicCaseTemplate(caseTemplateId: string): CivicCaseDef | undefined {
  return CIVIC_CASES_CATALOGUE.find((c) => c.caseTemplateId === caseTemplateId);
}

export function getCommunityServiceById(serviceId: string): CommunityServiceDef | undefined {
  return COMMUNITY_SERVICE_CATALOGUE.find((s) => s.serviceId === serviceId);
}

export function getSafetyCourseById(courseId: string): SafetyCourseDef | undefined {
  return SAFETY_COURSES_CATALOGUE.find((c) => c.courseId === courseId);
}
