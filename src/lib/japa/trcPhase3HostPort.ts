/**
 * TRC Phase 3 host port for Studio JapaWorldModule.
 * Uses contract-local apply until `/api/japa/identity` exists; persists into character saveBlob.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import type { JapaPlatformBridge, JapaTrcIdentity } from '@/lib/japa/bridge';
import {
  LocalPredictivePhase3HostPort,
  type CourseDef,
  type ExamDef,
  type IdentityState,
  type JapaPhase3HostPort,
  type JobDef,
  type Phase3ActionRequest,
  type Phase3ActionResult,
  type SchoolDef,
} from '@/lib/japa/phase3';

/**
 * Predictive port keyed by TRC user, with best-effort character saveBlob mirror.
 * `authorityMode` stays `local_predictive` until HTTP identity routes ship.
 */
export class TrcPhase3HostPort implements JapaPhase3HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private readonly inner: LocalPredictivePhase3HostPort;

  constructor(
    private readonly identity: JapaTrcIdentity,
    private readonly bridge: JapaPlatformBridge,
    characterId: string,
    preferredName: string,
    cityId: CityId,
    araAppearancePreset?: string,
  ) {
    this.inner = new LocalPredictivePhase3HostPort(
      characterId,
      preferredName,
      cityId,
      araAppearancePreset,
    );
  }

  async loadIdentityState(): Promise<IdentityState> {
    const state = await this.inner.loadIdentityState();
    void this.mirrorToServer(state);
    return state;
  }

  async applyPhase3Action(req: Phase3ActionRequest): Promise<Phase3ActionResult> {
    const result = await this.inner.applyPhase3Action(req);
    if (result.ok) void this.mirrorToServer(result.state);
    return result;
  }

  listSchoolsCatalogue(cityId: CityId): SchoolDef[] {
    return this.inner.listSchoolsCatalogue(cityId);
  }
  listCoursesCatalogue(cityId: CityId): CourseDef[] {
    return this.inner.listCoursesCatalogue(cityId);
  }
  listExamsCatalogue(cityId: CityId): ExamDef[] {
    return this.inner.listExamsCatalogue(cityId);
  }
  listJobsCatalogue(cityId: CityId): JobDef[] {
    return this.inner.listJobsCatalogue(cityId);
  }

  private async mirrorToServer(state: IdentityState) {
    try {
      const loaded = await this.bridge.loadCharacter();
      const existing = loaded.status === 'success' && loaded.data ? loaded.data : null;
      const prevBlob = (existing?.saveBlob as Record<string, unknown> | undefined) ?? {};
      await this.bridge.saveCharacter({
        characterId: existing?.characterId,
        displayName: this.identity.displayName || this.identity.username,
        cityId: state.cityId,
        characterAssetId: existing?.characterAssetId ?? null,
        appearance: existing?.appearance ?? {},
        position: existing?.position ?? { x: 0, y: 0, z: 0, yaw: 0 },
        saveBlob: {
          ...prevBlob,
          phase3Identity: state,
          schemaPhase3: state.schema,
        },
      });
    } catch {
      /* local predictive remains source of truth until identity API */
    }
  }
}
