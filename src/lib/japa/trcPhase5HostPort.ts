/**
 * TRC Phase 5 host port: TRC-authoritative via `/api/japa/social`.
 * Adult-only discovery uses the member's real age from the server.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import { JapaAuthorityClient } from '@/lib/japa/authorityClient';
import {
  createInitialSocialPhoneState,
  type JapaPhase5HostPort,
  type Phase5ActionRequest,
  type Phase5ActionResult,
  type SocialPhoneState,
} from '@/lib/japa/phase5';

/** Only used to draw a read-only world if the server cannot be reached. */
const OFFLINE_PLACEHOLDER_AGE = 18;

export class TrcPhase5HostPort implements JapaPhase5HostPort {
  readonly authorityMode = 'trc_authoritative' as const;
  private readonly client: JapaAuthorityClient<SocialPhoneState, Phase5ActionResult>;

  constructor(characterId: string, preferredName: string, cityId: CityId) {
    this.client = new JapaAuthorityClient(
      '/api/japa/social',
      () => createInitialSocialPhoneState(characterId, preferredName, cityId, OFFLINE_PLACEHOLDER_AGE),
    );
  }

  loadSocialState(): Promise<SocialPhoneState> {
    return this.client.load();
  }

  applyPhase5Action(req: Phase5ActionRequest): Promise<Phase5ActionResult> {
    return this.client.apply(req);
  }
}
