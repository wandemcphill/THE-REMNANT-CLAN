/**
 * TRC Phase 8 host port — TRC-authoritative via `/api/japa/consequences`.
 * Civic / legacy, non-graphic, no money fines. Permanent actions are decided by the server.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import { JapaAuthorityClient } from '@/lib/japa/authorityClient';
import {
  SAFETY_COURSES_CATALOGUE,
  createInitialConsequencesState,
  listCivicCasesForCity,
  listCommunityServicesForCity,
  type CivicCaseDef,
  type CommunityServiceDef,
  type ConsequencesState,
  type JapaPhase8HostPort,
  type Phase8ActionRequest,
  type Phase8ActionResult,
  type SafetyCourseDef,
} from '@/lib/japa/phase8';

export class TrcPhase8HostPort implements JapaPhase8HostPort {
  readonly authorityMode = 'trc_authoritative' as const;
  private readonly client: JapaAuthorityClient<ConsequencesState, Phase8ActionResult>;

  constructor(characterId: string, cityId: CityId) {
    this.client = new JapaAuthorityClient(
      '/api/japa/consequences',
      () => createInitialConsequencesState(characterId, cityId),
    );
  }

  loadConsequencesState(): Promise<ConsequencesState> {
    return this.client.load();
  }

  applyPhase8Action(req: Phase8ActionRequest): Promise<Phase8ActionResult> {
    return this.client.apply(req);
  }

  listCivicCaseTemplates(cityId: CityId): CivicCaseDef[] {
    return listCivicCasesForCity(cityId);
  }

  listCommunityServices(cityId: CityId): CommunityServiceDef[] {
    return listCommunityServicesForCity(cityId);
  }

  listSafetyCourses(): readonly SafetyCourseDef[] {
    return SAFETY_COURSES_CATALOGUE;
  }
}
