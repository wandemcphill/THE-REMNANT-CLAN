/**
 * TRC Phase 4 host port: TRC-authoritative via `/api/japa/relationships`.
 * The member's age comes from their locked date of birth on the server, never from the browser.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import { JapaAuthorityClient } from '@/lib/japa/authorityClient';
import {
  createInitialRelationshipsState,
  listSocialVenuesForCity,
  type JapaPhase4HostPort,
  type Phase4ActionRequest,
  type Phase4ActionResult,
  type RelationshipsState,
  type SocialVenueDef,
} from '@/lib/japa/phase4';

/** Only used to draw a read-only world if the server cannot be reached. */
const OFFLINE_PLACEHOLDER_AGE = 18;

export class TrcPhase4HostPort implements JapaPhase4HostPort {
  readonly authorityMode = 'trc_authoritative' as const;
  private readonly client: JapaAuthorityClient<RelationshipsState, Phase4ActionResult>;

  constructor(characterId: string, cityId: CityId) {
    this.client = new JapaAuthorityClient(
      '/api/japa/relationships',
      () => createInitialRelationshipsState(characterId, cityId, OFFLINE_PLACEHOLDER_AGE),
    );
  }

  loadRelationshipsState(): Promise<RelationshipsState> {
    return this.client.load();
  }

  applyPhase4Action(req: Phase4ActionRequest): Promise<Phase4ActionResult> {
    return this.client.apply(req);
  }

  listSocialVenues(cityId: CityId): SocialVenueDef[] {
    return listSocialVenuesForCity(cityId);
  }
}
