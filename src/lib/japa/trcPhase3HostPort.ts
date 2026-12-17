/**
 * TRC Phase 3 host port: TRC-authoritative via `/api/japa/identity`.
 * Career standing and credentials are decided by the server, and Phase 7 reads them from there.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import { JapaAuthorityClient } from '@/lib/japa/authorityClient';
import {
  createInitialIdentityState,
  listCoursesForCity,
  listExamsForCity,
  listJobsForCity,
  listSchoolsForCity,
  type CourseDef,
  type ExamDef,
  type IdentityState,
  type JapaPhase3HostPort,
  type JobDef,
  type Phase3ActionRequest,
  type Phase3ActionResult,
  type SchoolDef,
} from '@/lib/japa/phase3';

export class TrcPhase3HostPort implements JapaPhase3HostPort {
  readonly authorityMode = 'trc_authoritative' as const;
  private readonly client: JapaAuthorityClient<IdentityState, Phase3ActionResult>;

  constructor(characterId: string, preferredName: string, cityId: CityId, araAppearancePreset?: string) {
    this.client = new JapaAuthorityClient(
      '/api/japa/identity',
      () => createInitialIdentityState(characterId, preferredName, cityId, araAppearancePreset),
      undefined,
      araAppearancePreset ? { preset: araAppearancePreset } : {},
    );
  }

  loadIdentityState(): Promise<IdentityState> {
    return this.client.load();
  }

  applyPhase3Action(req: Phase3ActionRequest): Promise<Phase3ActionResult> {
    return this.client.apply(req);
  }

  listSchoolsCatalogue(cityId: CityId): SchoolDef[] {
    return listSchoolsForCity(cityId);
  }

  listCoursesCatalogue(cityId: CityId): CourseDef[] {
    return listCoursesForCity(cityId);
  }

  listExamsCatalogue(cityId: CityId): ExamDef[] {
    return listExamsForCity(cityId);
  }

  listJobsCatalogue(cityId: CityId): JobDef[] {
    return listJobsForCity(cityId);
  }
}
