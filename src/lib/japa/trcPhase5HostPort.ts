/**
 * TRC Phase 5 host port — local predictive until `/api/japa/social`.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import type { JapaPlatformBridge, JapaTrcIdentity } from '@/lib/japa/bridge';
import {
  LocalPredictivePhase5HostPort,
  type JapaPhase5HostPort,
  type Phase5ActionRequest,
  type Phase5ActionResult,
  type SocialPhoneState,
} from '@/lib/japa/phase5';

export class TrcPhase5HostPort implements JapaPhase5HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private readonly inner: LocalPredictivePhase5HostPort;

  constructor(
    private readonly identity: JapaTrcIdentity,
    private readonly bridge: JapaPlatformBridge,
    characterId: string,
    preferredName: string,
    cityId: CityId,
    playerAgeYears = 26,
  ) {
    this.inner = new LocalPredictivePhase5HostPort(
      characterId,
      preferredName,
      cityId,
      playerAgeYears,
    );
  }

  async loadSocialState(): Promise<SocialPhoneState> {
    const state = await this.inner.loadSocialState();
    void this.mirrorToServer(state);
    return state;
  }

  async applyPhase5Action(req: Phase5ActionRequest): Promise<Phase5ActionResult> {
    const result = await this.inner.applyPhase5Action(req);
    if (result.ok) void this.mirrorToServer(result.state);
    return result;
  }

  private async mirrorToServer(state: SocialPhoneState) {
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
          phase5Social: state,
          schemaPhase5: state.schema,
        },
      });
    } catch {
      /* local predictive until social API */
    }
  }
}
