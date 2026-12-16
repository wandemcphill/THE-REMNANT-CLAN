/**
 * TRC Phase 6 host port — local predictive until `/api/japa/shared`.
 * Soft Favor only — never TRC Coin / wallet.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import type { JapaPlatformBridge, JapaTrcIdentity } from '@/lib/japa/bridge';
import {
  LocalPredictivePhase6HostPort,
  type JapaPhase6HostPort,
  type Phase6ActionRequest,
  type Phase6ActionResult,
  type SharedSocialState,
  type SoftGiftDef,
} from '@/lib/japa/phase6';

export class TrcPhase6HostPort implements JapaPhase6HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private readonly inner: LocalPredictivePhase6HostPort;

  constructor(
    private readonly identity: JapaTrcIdentity,
    private readonly bridge: JapaPlatformBridge,
    characterId: string,
    cityId: CityId,
  ) {
    this.inner = new LocalPredictivePhase6HostPort(characterId, cityId);
  }

  async loadSharedState(): Promise<SharedSocialState> {
    const state = await this.inner.loadSharedState();
    void this.mirrorToServer(state);
    return state;
  }

  async applyPhase6Action(req: Phase6ActionRequest): Promise<Phase6ActionResult> {
    const result = await this.inner.applyPhase6Action(req);
    if (result.ok) void this.mirrorToServer(result.state);
    return result;
  }

  listSoftGifts(cityId: CityId): SoftGiftDef[] {
    return this.inner.listSoftGifts(cityId);
  }

  private async mirrorToServer(state: SharedSocialState) {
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
          phase6Shared: state,
          schemaPhase6: state.schema,
        },
      });
    } catch {
      /* local predictive until shared API */
    }
  }
}
