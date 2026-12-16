/**
 * TRC Phase 6 host port: TRC-authoritative via `/api/japa/shared`.
 * Favor is a soft ledger held by the server; Phase 7 eligibility reads it from there.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import { JapaAuthorityClient } from '@/lib/japa/authorityClient';
import {
  createInitialSharedSocialState,
  listSoftGiftsForCity,
  type JapaPhase6HostPort,
  type Phase6ActionRequest,
  type Phase6ActionResult,
  type SharedSocialState,
  type SoftGiftDef,
} from '@/lib/japa/phase6';

export class TrcPhase6HostPort implements JapaPhase6HostPort {
  readonly authorityMode = 'trc_authoritative' as const;
  private readonly client: JapaAuthorityClient<SharedSocialState, Phase6ActionResult>;

  constructor(characterId: string, cityId: CityId) {
    this.client = new JapaAuthorityClient(
      '/api/japa/shared',
      () => createInitialSharedSocialState(characterId, cityId),
    );
  }

  loadSharedState(): Promise<SharedSocialState> {
    return this.client.load();
  }

  applyPhase6Action(req: Phase6ActionRequest): Promise<Phase6ActionResult> {
    return this.client.apply(req);
  }

  listSoftGifts(cityId: CityId): SoftGiftDef[] {
    return listSoftGiftsForCity(cityId);
  }
}
