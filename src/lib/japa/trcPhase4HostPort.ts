/**
 * TRC Phase 4 host port — local predictive until `/api/japa/relationships`.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import type { JapaPlatformBridge, JapaTrcIdentity } from '@/lib/japa/bridge';
import {
  LocalPredictivePhase4HostPort,
  type JapaPhase4HostPort,
  type Phase4ActionRequest,
  type Phase4ActionResult,
  type RelationshipsState,
  type SocialVenueDef,
} from '@/lib/japa/phase4';

export class TrcPhase4HostPort implements JapaPhase4HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private readonly inner: LocalPredictivePhase4HostPort;

  constructor(
    private readonly identity: JapaTrcIdentity,
    private readonly bridge: JapaPlatformBridge,
    characterId: string,
    cityId: CityId,
    playerAgeYears = 26,
  ) {
    this.inner = new LocalPredictivePhase4HostPort(characterId, cityId, playerAgeYears);
  }

  async loadRelationshipsState(): Promise<RelationshipsState> {
    const state = await this.inner.loadRelationshipsState();
    void this.mirrorToServer(state);
    return state;
  }

  async applyPhase4Action(req: Phase4ActionRequest): Promise<Phase4ActionResult> {
    const result = await this.inner.applyPhase4Action(req);
    if (result.ok) void this.mirrorToServer(result.state);
    return result;
  }

  listSocialVenues(cityId: CityId): SocialVenueDef[] {
    return this.inner.listSocialVenues(cityId);
  }

  private async mirrorToServer(state: RelationshipsState) {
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
          phase4Relationships: state,
          schemaPhase4: state.schema,
        },
      });
    } catch {
      /* local predictive until relationships API */
    }
  }
}
