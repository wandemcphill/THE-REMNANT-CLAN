/**
 * TRC Phase 9 host port — local predictive until `/api/japa/production`.
 * Telemetry consent defaults OFF.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import type { JapaPlatformBridge, JapaTrcIdentity } from '@/lib/japa/bridge';
import {
  LocalPredictivePhase9HostPort,
  type JapaPhase9HostPort,
  type LaunchReadinessItem,
  type Phase9ActionRequest,
  type Phase9ActionResult,
  type ProductionState,
} from '@/lib/japa/phase9';

export class TrcPhase9HostPort implements JapaPhase9HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private readonly inner: LocalPredictivePhase9HostPort;

  constructor(
    private readonly identity: JapaTrcIdentity,
    private readonly bridge: JapaPlatformBridge,
    characterId: string,
    cityId: CityId,
  ) {
    this.inner = new LocalPredictivePhase9HostPort(characterId, cityId);
  }

  async loadProductionState(): Promise<ProductionState> {
    const state = await this.inner.loadProductionState();
    void this.mirrorToServer(state);
    return state;
  }

  async applyPhase9Action(req: Phase9ActionRequest): Promise<Phase9ActionResult> {
    const result = await this.inner.applyPhase9Action(req);
    if (result.ok) void this.mirrorToServer(result.state);
    return result;
  }

  listLaunchReadinessChecks(): readonly LaunchReadinessItem[] {
    return this.inner.listLaunchReadinessChecks();
  }

  private async mirrorToServer(state: ProductionState) {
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
          phase9Production: state,
          schemaPhase9: state.schema,
        },
      });
    } catch {
      /* local predictive until production API */
    }
  }
}
