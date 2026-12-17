/**
 * Server authority for JAPA Phases 7-9.
 *
 * The phase packages ship pure `applyPhaseNActionLocal` reducers. Here the server runs them
 * against state it holds itself, so the browser can only ask for an action, never write state.
 * Persistence is compare-and-swap on the state revision, so concurrent requests cannot overwrite
 * each other. Soft ledgers only: nothing here touches TRC Coin or wallets.
 */

import { applyDailyLifeActionLocal } from '@/lib/japa/phase2/applyAction';
import { advanceVitalState } from '@/lib/japa/phase2/decay';
import { createInitialVitalState } from '@/lib/japa/phase2/hostAdapter';
import {
  PHASE2_VITALS_SCHEMA,
  type DailyLifeActionRequest,
  type DailyLifeActionResult,
  type VitalState,
} from '@/lib/japa/phase2/types';
import { applyPhase3ActionLocal } from '@/lib/japa/phase3/applyAction';
import { createInitialIdentityState } from '@/lib/japa/phase3/hostAdapter';
import {
  PHASE3_IDENTITY_SCHEMA,
  type IdentityState,
  type Phase3ActionRequest,
  type Phase3ActionResult,
} from '@/lib/japa/phase3/types';
import { applyPhase4ActionLocal } from '@/lib/japa/phase4/applyAction';
import { createInitialRelationshipsState } from '@/lib/japa/phase4/hostAdapter';
import {
  PHASE4_RELATIONSHIPS_SCHEMA,
  type Phase4ActionRequest,
  type Phase4ActionResult,
  type RelationshipsState,
} from '@/lib/japa/phase4/types';
import { applyPhase5ActionLocal } from '@/lib/japa/phase5/applyAction';
import { createInitialSocialPhoneState } from '@/lib/japa/phase5/hostAdapter';
import {
  PHASE5_SOCIAL_SCHEMA,
  type Phase5ActionRequest,
  type Phase5ActionResult,
  type SocialPhoneState,
} from '@/lib/japa/phase5/types';
import { applyPhase6ActionLocal } from '@/lib/japa/phase6/applyAction';
import { createInitialSharedSocialState } from '@/lib/japa/phase6/hostAdapter';
import {
  PHASE6_SHARED_SCHEMA,
  type Phase6ActionRequest,
  type Phase6ActionResult,
  type SharedSocialState,
} from '@/lib/japa/phase6/types';
import { applyPhase7ActionLocal } from '@/lib/japa/phase7/applyAction';
import { createInitialVenturesState } from '@/lib/japa/phase7/hostAdapter';
import {
  PHASE7_VENTURES_SCHEMA,
  type Phase7ActionRequest,
  type Phase7ActionResult,
  type Phase7CrossPhaseContext,
  type VenturesState,
} from '@/lib/japa/phase7/types';
import { applyPhase8ActionLocal } from '@/lib/japa/phase8/applyAction';
import { createInitialConsequencesState } from '@/lib/japa/phase8/hostAdapter';
import {
  PHASE8_CONSEQUENCES_SCHEMA,
  type ConsequencesState,
  type Phase8ActionRequest,
  type Phase8ActionResult,
} from '@/lib/japa/phase8/types';
import { applyPhase9ActionLocal } from '@/lib/japa/phase9/applyAction';
import { createInitialProductionState } from '@/lib/japa/phase9/hostAdapter';
import {
  PHASE9_PRODUCTION_SCHEMA,
  type Phase9ActionRequest,
  type Phase9ActionResult,
  type ProductionState,
} from '@/lib/japa/phase9/types';
import type { CityId } from '@/games/japa/studio/contracts/types';
import { QUEST_CLAIMS_SCHEMA, type QuestClaimRequest, type QuestClaimsState } from '@/lib/japa/quests';
import { applyQuestClaim, createInitialQuestClaimsState, type QuestClaimReduction } from './questClaims';

export type PhaseKey =
  | 'phase2Vitals'
  | 'phase3Identity'
  | 'phase4Relationships'
  | 'phase5Social'
  | 'phase6Shared'
  | 'phase7Ventures'
  | 'phase8Consequences'
  | 'phase9Production'
  | 'questClaims';

/** Everything the server knows when it creates a phase's first state. */
export interface PhaseInitContext {
  characterId: string;
  cityId: CityId;
  /** Whole years from the member's locked, server-held date of birth. Always 18 or over. */
  ageYears: number;
  displayName: string;
  /** Optional, client-suggested cosmetic or start values, validated by the route. */
  timeOfDay?: number;
  appearancePreset?: string;
}

/** Where a phase state lives. The Supabase implementation sits in `characterStore.ts`. */
export interface PhaseAuthorityStore {
  /** Whole save blob, used to derive cross-phase context. */
  readBlob(): Promise<Record<string, unknown>>;
  /** Atomically replace `key` when its stored revision still equals `prevRevision` (null when absent). */
  compareAndSwap(key: PhaseKey, prevRevision: number | null, next: unknown): Promise<boolean>;
  init: PhaseInitContext;
}

interface PhaseState {
  schema: string;
  revision: number;
  characterId: string;
}

interface PhaseResult<S extends PhaseState> {
  ok: boolean;
  state: S;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}

export interface PhaseSpec<S extends PhaseState, Req extends object, Res extends PhaseResult<S>> {
  key: PhaseKey;
  schema: string;
  createInitial(init: PhaseInitContext): S;
  apply(state: S, req: Req): Res;
  /** Server-side rewrite of the request before it is applied (identity, derived context). */
  prepare(req: Req, state: S, blob: Record<string, unknown>, init: PhaseInitContext): Req;
  /** Optional time-based catch-up applied when the state is loaded (for example vitals decay). */
  advanceOnLoad?(state: S, nowIso: string): S;
}

const MAX_ATTEMPTS = 4;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readStored<S extends PhaseState>(blob: Record<string, unknown>, spec: { key: PhaseKey; schema: string }): S | null {
  const raw = blob[spec.key];
  if (!isObject(raw)) return null;
  if (raw.schema !== spec.schema || typeof raw.revision !== 'number') return null;
  return raw as unknown as S;
}

async function loadOrInit<S extends PhaseState, Req extends object, Res extends PhaseResult<S>>(
  spec: PhaseSpec<S, Req, Res>,
  store: PhaseAuthorityStore,
): Promise<{ state: S; blob: Record<string, unknown> }> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const blob = await store.readBlob();
    const stored = readStored<S>(blob, spec);
    if (stored) return { state: stored, blob };

    const initial = spec.createInitial(store.init);
    const prevRevision = isObject(blob[spec.key]) ? (blob[spec.key] as { revision?: unknown }).revision : null;
    const swapped = await store.compareAndSwap(
      spec.key,
      typeof prevRevision === 'number' ? prevRevision : null,
      initial,
    );
    if (swapped) return { state: initial, blob };
  }
  throw new PhaseAuthorityError('STATE_CONTENTION', 'Could not initialise phase state');
}

export class PhaseAuthorityError extends Error {
  constructor(
    readonly code: 'STATE_CONTENTION' | 'INVALID_REQUEST',
    message: string,
  ) {
    super(message);
    this.name = 'PhaseAuthorityError';
  }
}

export async function loadPhaseState<S extends PhaseState, Req extends object, Res extends PhaseResult<S>>(
  spec: PhaseSpec<S, Req, Res>,
  store: PhaseAuthorityStore,
): Promise<S> {
  const { state } = await loadOrInit(spec, store);
  if (!spec.advanceOnLoad) return state;

  const advanced = spec.advanceOnLoad(state, new Date().toISOString());
  const next = { ...advanced, revision: state.revision + 1 };
  // A lost race just means someone else already moved the state on; return what we read.
  return (await store.compareAndSwap(spec.key, state.revision, next)) ? next : state;
}

export async function applyPhaseAction<S extends PhaseState, Req extends object, Res extends PhaseResult<S>>(
  spec: PhaseSpec<S, Req, Res>,
  store: PhaseAuthorityStore,
  rawRequest: unknown,
): Promise<Res> {
  if (!isObject(rawRequest) || typeof rawRequest.actionType !== 'string') {
    throw new PhaseAuthorityError('INVALID_REQUEST', 'Missing actionType');
  }

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const { state, blob } = await loadOrInit(spec, store);
    const prepared = spec.prepare(
      {
        ...(rawRequest as unknown as Req),
        schema: spec.schema,
        characterId: state.characterId,
        // The server clock decides when an action happened, so decay and cooldowns cannot be dodged.
        clientAtIso: new Date().toISOString(),
      },
      state,
      blob,
      store.init,
    );
    const result = spec.apply(state, prepared);
    const authoritative = { ...result, authorityMode: 'trc_authoritative' as const };
    if (!result.ok) return authoritative;

    const swapped = await store.compareAndSwap(spec.key, state.revision, result.state);
    if (swapped) return authoritative;
    // Another request changed the state between our read and write: re-read and re-apply.
  }
  throw new PhaseAuthorityError('STATE_CONTENTION', 'Phase state changed too quickly, please retry');
}

// ---- Phase 7 context ------------------------------------------------------------------

function finiteNumber(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

/** Re-derives Phase 7 eligibility context from the saved Phase 3 and Phase 6 state, never from the request. */
export function deriveVenturesContext(blob: Record<string, unknown>): Phase7CrossPhaseContext {
  const identity = isObject(blob.phase3Identity) ? blob.phase3Identity : {};
  const employment = isObject(identity.employment) ? identity.employment : {};
  const education = isObject(identity.education) ? identity.education : {};
  const shared = isObject(blob.phase6Shared) ? blob.phase6Shared : {};
  const credentials = Array.isArray(education.earnedCredentialIds)
    ? education.earnedCredentialIds.filter((id): id is string => typeof id === 'string').slice(0, 100)
    : [];
  return {
    careerStanding: finiteNumber(employment.careerStanding, 0, 0, 100),
    credentialIds: credentials,
    favorBalance: finiteNumber(shared.favorBalance, 12, 0, 1_000_000),
  };
}

export const PHASE7_SPEC: PhaseSpec<VenturesState, Phase7ActionRequest, Phase7ActionResult> = {
  key: 'phase7Ventures',
  schema: PHASE7_VENTURES_SCHEMA,
  createInitial: (i) => createInitialVenturesState(i.characterId, i.cityId),
  apply: applyPhase7ActionLocal,
  prepare: (req, _state, blob) => ({ ...req, context: deriveVenturesContext(blob) }),
};

export const PHASE8_SPEC: PhaseSpec<ConsequencesState, Phase8ActionRequest, Phase8ActionResult> = {
  key: 'phase8Consequences',
  schema: PHASE8_CONSEQUENCES_SCHEMA,
  createInitial: (i) => createInitialConsequencesState(i.characterId, i.cityId),
  apply: applyPhase8ActionLocal,
  prepare: (req) => req,
};

export const PHASE9_SPEC: PhaseSpec<ProductionState, Phase9ActionRequest, Phase9ActionResult> = {
  key: 'phase9Production',
  schema: PHASE9_PRODUCTION_SCHEMA,
  createInitial: (i) => createInitialProductionState(i.characterId, i.cityId),
  apply: applyPhase9ActionLocal,
  prepare: (req) => req,
};

// ---- Phases 2-6 ----------------------------------------------------------------------

function sanitizeTimeOfDay(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? ((value % 24) + 24) % 24 : 16.2;
}

export const PHASE2_SPEC: PhaseSpec<VitalState, DailyLifeActionRequest, DailyLifeActionResult> = {
  key: 'phase2Vitals',
  schema: PHASE2_VITALS_SCHEMA,
  createInitial: (i) => createInitialVitalState(i.characterId, i.cityId, sanitizeTimeOfDay(i.timeOfDay)),
  apply: applyDailyLifeActionLocal,
  prepare: (req) => req,
  advanceOnLoad: (state, nowIso) => advanceVitalState(state, nowIso),
};

export const PHASE3_SPEC: PhaseSpec<IdentityState, Phase3ActionRequest, Phase3ActionResult> = {
  key: 'phase3Identity',
  schema: PHASE3_IDENTITY_SCHEMA,
  createInitial: (i) =>
    createInitialIdentityState(i.characterId, i.displayName, i.cityId, i.appearancePreset ?? 'david_kalu'),
  apply: applyPhase3ActionLocal,
  prepare: (req) => req,
};

/** The member's real age always wins over whatever the browser sends. */
export const PHASE4_SPEC: PhaseSpec<RelationshipsState, Phase4ActionRequest, Phase4ActionResult> = {
  key: 'phase4Relationships',
  schema: PHASE4_RELATIONSHIPS_SCHEMA,
  createInitial: (i) => createInitialRelationshipsState(i.characterId, i.cityId, i.ageYears),
  apply: applyPhase4ActionLocal,
  prepare: (req, _state, _blob, init) => ({ ...req, playerAgeYears: init.ageYears }),
};

export const PHASE5_SPEC: PhaseSpec<SocialPhoneState, Phase5ActionRequest, Phase5ActionResult> = {
  key: 'phase5Social',
  schema: PHASE5_SOCIAL_SCHEMA,
  createInitial: (i) => createInitialSocialPhoneState(i.characterId, i.displayName, i.cityId, i.ageYears),
  apply: applyPhase5ActionLocal,
  prepare: (req, _state, _blob, init) => ({ ...req, playerAgeYears: init.ageYears }),
};

export const PHASE6_SPEC: PhaseSpec<SharedSocialState, Phase6ActionRequest, Phase6ActionResult> = {
  key: 'phase6Shared',
  schema: PHASE6_SHARED_SCHEMA,
  createInitial: (i) => createInitialSharedSocialState(i.characterId, i.cityId),
  apply: applyPhase6ActionLocal,
  prepare: (req) => req,
};
export const QUEST_SPEC: PhaseSpec<QuestClaimsState, QuestClaimRequest, QuestClaimReduction> = {
  key: 'questClaims',
  schema: QUEST_CLAIMS_SCHEMA,
  createInitial: (i) => createInitialQuestClaimsState(i.characterId),
  apply: applyQuestClaim,
  prepare: (req) => req,
};

/** Read-modify-write one phase state with the same compare-and-swap rules as an action. */
export async function patchPhaseState<S extends PhaseState, Req extends object, Res extends PhaseResult<S>>(
  spec: PhaseSpec<S, Req, Res>,
  store: PhaseAuthorityStore,
  patch: (state: S) => S,
): Promise<S> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const { state } = await loadOrInit(spec, store);
    const next = patch(state);
    if (next === state) return state;
    if (await store.compareAndSwap(spec.key, state.revision, next)) return next;
  }
  throw new PhaseAuthorityError('STATE_CONTENTION', 'Phase state changed too quickly, please retry');
}