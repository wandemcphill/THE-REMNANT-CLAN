import type { CityId } from '@/games/japa/studio/contracts/types';
import {
  CourseDef,
  CredentialDef,
  ExamDef,
  JobDef,
  SchoolDef,
} from './types';

/**
 * Frozen Phase 3 School, Course, Exam, Credential & Job Catalogues
 * covering global programs plus Lagos, London, and Atlanta institutions.
 * Zero salary, tuition, TRC Coin, or wallet fields.
 */
export const PHASE3_SCHOOLS: readonly SchoolDef[] = [
  {
    schoolId: 'school.global.civic_open',
    name: 'Global Open Civic Institute',
    cityScope: 'global',
    focus: 'Foundations & Digital Fluency',
    description: 'Accessible open-enrollment workshops for everyday communication, numeracy, and digital literacy.',
  },
  {
    schoolId: 'school.lagos.vi_commerce',
    name: 'Victoria Island School of Commerce & Tech',
    cityScope: 'lagos',
    focus: 'Trade, Logistics & Digital Product',
    description: 'Practical West African commerce, dispatch logistics, and product studio tracks on Victoria Island.',
  },
  {
    schoolId: 'school.london.shoreditch_guild',
    name: 'Shoreditch Design & Hospitality Guild',
    cityScope: 'london',
    focus: 'Creative Direction & Service Craft',
    description: 'East London studio craft, specialty hospitality standards, and urban operations training.',
  },
  {
    schoolId: 'school.atlanta.peachtree_poly',
    name: 'Peachtree Midtown Polytechnic',
    cityScope: 'atlanta',
    focus: 'Media Operations & Civic Leadership',
    description: 'Midtown Atlanta media production, civic administration, and modern enterprise operations.',
  },
];

export const PHASE3_CREDENTIALS: readonly CredentialDef[] = [
  {
    credentialId: 'cred.global.digital_foundations',
    name: 'Digital & Workplace Foundations Certificate',
    cityScope: 'global',
    issuerName: 'Global Open Civic Institute',
    summary: 'Verified everyday digital systems, structured communication, and practical numeracy.',
  },
  {
    credentialId: 'cred.lagos.commerce_ops',
    name: 'Lagos Commerce & Operations Diploma',
    cityScope: 'lagos',
    issuerName: 'Victoria Island School of Commerce & Tech',
    summary: 'Recognized across Victoria Island offices and commercial dispatch hubs.',
  },
  {
    credentialId: 'cred.london.creative_hospitality',
    name: 'Shoreditch Studio & Service Guild Distinction',
    cityScope: 'london',
    issuerName: 'Shoreditch Design & Hospitality Guild',
    summary: 'Qualifies holders for creative studio direction and flagship London hospitality roles.',
  },
  {
    credentialId: 'cred.atlanta.midtown_media_ops',
    name: 'Peachtree Media & Operations Credential',
    cityScope: 'atlanta',
    issuerName: 'Peachtree Midtown Polytechnic',
    summary: 'Demonstrates cross-team studio production, leadership, and civic operations readiness.',
  },
];

export const PHASE3_COURSES: readonly CourseDef[] = [
  {
    courseId: 'course.global.digital_foundations',
    schoolId: 'school.global.civic_open',
    name: 'Workplace Digital & Communication Core',
    cityScope: 'global',
    description: 'Build clear communication, spreadsheet numeracy, and reliable workflow habits.',
    progressPerSession: 35,
    sessionSkillGains: { digital: 4, communication: 3, numeracy: 2 },
    examId: 'exam.global.digital_foundations',
  },
  {
    courseId: 'course.lagos.vi_commerce_ops',
    schoolId: 'school.lagos.vi_commerce',
    name: 'Island Trade & Logistics Operations',
    cityScope: 'lagos',
    description: 'Master Lagos corridor supply coordination, vendor negotiation, and operational leadership.',
    progressPerSession: 34,
    sessionSkillGains: { trade: 5, operations: 4, communication: 2 },
    examId: 'exam.lagos.vi_commerce_ops',
  },
  {
    courseId: 'course.london.shoreditch_creative',
    schoolId: 'school.london.shoreditch_guild',
    name: 'Shoreditch Visual Craft & Client Studio',
    cityScope: 'london',
    description: 'Refine studio direction, editorial presentation, and East London service standards.',
    progressPerSession: 34,
    sessionSkillGains: { creative: 5, communication: 3, digital: 3 },
    examId: 'exam.london.shoreditch_creative',
  },
  {
    courseId: 'course.atlanta.peachtree_ops',
    schoolId: 'school.atlanta.peachtree_poly',
    name: 'Peachtree Media Production & Civic Leadership',
    cityScope: 'atlanta',
    description: 'Coordinate studio production pipelines, team leadership, and civic outreach.',
    progressPerSession: 34,
    sessionSkillGains: { leadership: 4, creative: 4, civic: 3 },
    examId: 'exam.atlanta.peachtree_ops',
  },
];

export const PHASE3_EXAMS: readonly ExamDef[] = [
  {
    examId: 'exam.global.digital_foundations',
    courseId: 'course.global.digital_foundations',
    name: 'Workplace Digital Core Assessment',
    cityScope: 'global',
    minCourseProgress: 100,
    minSkills: { digital: 28, communication: 25 },
    awardsCredentialId: 'cred.global.digital_foundations',
    description: 'Practical assessment covering workplace digital tools and clear client reporting.',
  },
  {
    examId: 'exam.lagos.vi_commerce_ops',
    courseId: 'course.lagos.vi_commerce_ops',
    name: 'Victoria Island Commerce Board Exam',
    cityScope: 'lagos',
    minCourseProgress: 100,
    minSkills: { trade: 28, operations: 26 },
    awardsCredentialId: 'cred.lagos.commerce_ops',
    description: 'Evaluates regional logistics routing, trade coordination, and team reliability.',
  },
  {
    examId: 'exam.london.shoreditch_creative',
    courseId: 'course.london.shoreditch_creative',
    name: 'Shoreditch Guild Portfolio Review',
    cityScope: 'london',
    minCourseProgress: 100,
    minSkills: { creative: 28, communication: 26 },
    awardsCredentialId: 'cred.london.creative_hospitality',
    description: 'Live portfolio critique and hospitality service presentation before guild fellows.',
  },
  {
    examId: 'exam.atlanta.peachtree_ops',
    courseId: 'course.atlanta.peachtree_ops',
    name: 'Peachtree Polytechnic Capstone Exam',
    cityScope: 'atlanta',
    minCourseProgress: 100,
    minSkills: { leadership: 22, creative: 26 },
    awardsCredentialId: 'cred.atlanta.midtown_media_ops',
    description: 'Capstone review of production leadership and civic operations execution.',
  },
];

export const PHASE3_JOBS: readonly JobDef[] = [
  {
    jobId: 'job.global.cafe_barista',
    title: 'Neighborhood Café Barista',
    employerName: 'District Coffee Counter',
    cityScope: 'global',
    venue: 'cafe_counter',
    description: 'Welcome neighbors, pull espresso shots, and keep the café counter humming.',
    requiredCredentialIds: [],
    minSkills: { communication: 18 },
    shiftStandingGain: 5,
    shiftSkillGains: { communication: 2, operations: 1 },
    suggestedVitalCosts: { energy: 10, hydration: 6 },
  },
  {
    jobId: 'job.global.street_courier',
    title: 'District Dispatch Runner',
    employerName: 'Civic Express Dispatch',
    cityScope: 'global',
    venue: 'street_dispatch',
    description: 'Coordinate swift parcel handoffs and local deliveries along the district corridor.',
    requiredCredentialIds: [],
    minSkills: { operations: 16 },
    shiftStandingGain: 5,
    shiftSkillGains: { operations: 2, trade: 2 },
    suggestedVitalCosts: { energy: 12, hydration: 8 },
  },
  {
    jobId: 'job.lagos.vi_ops_analyst',
    title: 'Victoria Island Trade Operations Analyst',
    employerName: 'Eko Maritime & Trade Desk',
    cityScope: 'lagos',
    venue: 'office_desk',
    description: 'Coordinate port-to-island freight schedules and merchant partner accounts.',
    requiredCredentialIds: ['cred.lagos.commerce_ops'],
    minSkills: { trade: 28, operations: 26 },
    shiftStandingGain: 8,
    shiftSkillGains: { trade: 3, operations: 2, leadership: 1 },
    suggestedVitalCosts: { energy: 10, hydration: 5 },
  },
  {
    jobId: 'job.lagos.kola_roaster',
    title: 'Kola & Clay Shift Lead',
    employerName: 'Kola & Clay Specialty Café',
    cityScope: 'lagos',
    venue: 'cafe_counter',
    description: 'Lead afternoon coffee service and welcome founders across Victoria Island Crescent.',
    requiredCredentialIds: [],
    minSkills: { communication: 20, trade: 18 },
    shiftStandingGain: 6,
    shiftSkillGains: { communication: 2, leadership: 2 },
    suggestedVitalCosts: { energy: 10, hydration: 6 },
  },
  {
    jobId: 'job.london.shoreditch_designer',
    title: 'Redchurch Studio Creative Associate',
    employerName: 'Redchurch Collective Studio',
    cityScope: 'london',
    venue: 'studio_desk',
    description: 'Produce visual identity decks and spatial layouts for East London partners.',
    requiredCredentialIds: ['cred.london.creative_hospitality'],
    minSkills: { creative: 28, digital: 24 },
    shiftStandingGain: 8,
    shiftSkillGains: { creative: 3, digital: 2, communication: 1 },
    suggestedVitalCosts: { energy: 9, hydration: 5 },
  },
  {
    jobId: 'job.london.redchurch_office_coord',
    title: 'East London Workspace Coordinator',
    employerName: 'Thames & Brick Advisory',
    cityScope: 'london',
    venue: 'office_desk',
    description: 'Manage daily briefings, schedules, and client reception on Redchurch Terrace.',
    requiredCredentialIds: [],
    minSkills: { communication: 22, digital: 22 },
    shiftStandingGain: 6,
    shiftSkillGains: { operations: 2, communication: 2, civic: 1 },
    suggestedVitalCosts: { energy: 9, hydration: 5 },
  },
  {
    jobId: 'job.atlanta.peachtree_producer',
    title: 'Midtown Media & Production Lead',
    employerName: 'Peachtree Signal Studios',
    cityScope: 'atlanta',
    venue: 'studio_desk',
    description: 'Run recording schedules, crew logistics, and civic broadcast campaigns in Midtown.',
    requiredCredentialIds: ['cred.atlanta.midtown_media_ops'],
    minSkills: { creative: 26, leadership: 22 },
    shiftStandingGain: 8,
    shiftSkillGains: { leadership: 3, creative: 2, civic: 1 },
    suggestedVitalCosts: { energy: 10, hydration: 6 },
  },
  {
    jobId: 'job.atlanta.midtown_office_assoc',
    title: 'Peachtree Civic Operations Associate',
    employerName: 'Piedmont Corridor Partners',
    cityScope: 'atlanta',
    venue: 'office_desk',
    description: 'Support district community planning, analytics, and local business outreach.',
    requiredCredentialIds: [],
    minSkills: { communication: 20, numeracy: 20 },
    shiftStandingGain: 6,
    shiftSkillGains: { civic: 2, numeracy: 2, operations: 1 },
    suggestedVitalCosts: { energy: 9, hydration: 5 },
  },
];

export function listSchoolsForCity(cityId: CityId): SchoolDef[] {
  return PHASE3_SCHOOLS.filter((s) => s.cityScope === cityId || s.cityScope === 'global');
}

export function listCoursesForCity(cityId: CityId): CourseDef[] {
  return PHASE3_COURSES.filter((c) => c.cityScope === cityId || c.cityScope === 'global');
}

export function listExamsForCity(cityId: CityId): ExamDef[] {
  return PHASE3_EXAMS.filter((e) => e.cityScope === cityId || e.cityScope === 'global');
}

export function listJobsForCity(cityId: CityId): JobDef[] {
  return PHASE3_JOBS.filter((j) => j.cityScope === cityId || j.cityScope === 'global');
}

export function getSchool(schoolId: string): SchoolDef | undefined {
  return PHASE3_SCHOOLS.find((s) => s.schoolId === schoolId);
}

export function getCourse(courseId: string): CourseDef | undefined {
  return PHASE3_COURSES.find((c) => c.courseId === courseId);
}

export function getExam(examId: string): ExamDef | undefined {
  return PHASE3_EXAMS.find((e) => e.examId === examId);
}

export function getJob(jobId: string): JobDef | undefined {
  return PHASE3_JOBS.find((j) => j.jobId === jobId);
}

export function getCredential(credentialId: string): CredentialDef | undefined {
  return PHASE3_CREDENTIALS.find((c) => c.credentialId === credentialId);
}
