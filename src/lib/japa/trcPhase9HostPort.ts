/**
 * TRC Phase 9 host port — TRC-authoritative via `/api/japa/production`.
 * Telemetry consent defaults OFF and is recorded by the server.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import { JapaAuthorityClient } from '@/lib/japa/authorityClient';
import {
  LAUNCH_READINESS_BASELINE,
  createInitialProductionState,
  type JapaPhase9HostPort,
  type LaunchReadinessItem,
  type Phase9ActionRequest,
  type Phase9ActionResult,
  type ProductionState,
} from '@/lib/japa/phase9';

export class TrcPhase9HostPort implements JapaPhase9HostPort {
  readonly authorityMode = 'trc_authoritative' as const;
  private readonly client: JapaAuthorityClient<ProductionState, Phase9ActionResult>;

  constructor(characterId: string, cityId: CityId) {
    this.client = new JapaAuthorityClient(
      '/api/japa/production',
      () => createInitialProductionState(characterId, cityId),
    );
  }

  loadProductionState(): Promise<ProductionState> {
    return this.client.load();
  }

  applyPhase9Action(req: Phase9ActionRequest): Promise<Phase9ActionResult> {
    return this.client.apply(req);
  }

  listLaunchReadinessChecks(): readonly LaunchReadinessItem[] {
    return LAUNCH_READINESS_BASELINE;
  }
}
