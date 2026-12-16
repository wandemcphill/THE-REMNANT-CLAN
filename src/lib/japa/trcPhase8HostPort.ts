/**
 * TRC Phase 8 host port — local predictive until `/api/japa/consequences`.
 * Civic / legacy, non-graphic, no money fines.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import type { JapaPlatformBridge, JapaTrcIdentity } from '@/lib/japa/bridge';
import {
  LocalPredictivePhase8HostPort,
  type CivicCaseDef,
  type CommunityServiceDef,
  type ConsequencesState,
  type JapaPhase8HostPort,
  type Phase8ActionRequest,
  type Phase8ActionResult,
  type SafetyCourseDef,
} from '@/lib/japa/phase8';

export class TrcPhase8HostPort implements JapaPhase8HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private readonly inner: LocalPredictivePhase8HostPort;

  constructor(
    private readonly identity: JapaTrcIdentity,
    private readonly bridge: JapaPlatformBridge,
    characterId: string,
    cityId: CityId,
  ) {
    this.inner = new LocalPredictivePhase8HostPort(characterId, cityId);
  }

  async loadConsequencesState(): Promise<ConsequencesState> {
    const state = await this.inner.loadConsequencesState();
    void this.mirrorToServer(state);
    return state;
  }

  async applyPhase8Action(req: Phase8ActionRequest): Promise<Phase8ActionResult> {
    const result = await this.inner.applyPhase8Action(req);
    if (result.ok) void this.mirrorToServer(result.state);
    return result;
  }

  listCivicCaseTemplates(cityId: CityId): CivicCaseDef[] {
    return this.inner.listCivicCaseTemplates(cityId);
  }

  listCommunityServices(cityId: CityId): CommunityServiceDef[] {
    return this.inner.listCommunityServices(cityId);
  }

  listSafetyCourses(): readonly SafetyCourseDef[] {
    return this.inner.listSafetyCourses();
  }

  private async mirrorToServer(state: ConsequencesState) {
    try {
      const loaded = await this.bridge.loadCharacter();
      const existing = loaded.status === 'success' && loaded.data ? loaded.data : null;
      const prevBlob = (existing?.saveBlob as Record<string, unknown> | undefined) ?? {};
      await this.bridge.saveCharacter({
        characterId: existing?.characterId,
        displayName: this.identity.displayName || this.identity.username,
        cityId: existing?.cityId ?? ('lagos' as CityId),
        characterAssetId: existing?.characterAssetId ?? null,
        appearance: existing?.appearance ?? {},
        position: existing?.position ?? { x: 0, y: 0, z: 0, yaw: 0 },
        saveBlob: {
          ...prevBlob,
          phase8Consequences: state,
          schemaPhase8: state.schema,
        },
      });
    } catch {
      /* local predictive until consequences API */
    }
  }
}
