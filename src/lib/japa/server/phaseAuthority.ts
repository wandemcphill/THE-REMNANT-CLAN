/**
 * Server authority for JAPA Phases 7-9.
 *
 * The phase packages ship pure `applyPhaseNActionLocal` reducers. Here the server runs them
 * against state it holds itself, so the browser can only ask for an action, never write state.
 * Persistence is compare-and-swap on the state revision, so concurrent requests cannot overwrite
 * each other. Soft ledgers only: nothing here touches TRC Coin or wallets.
 */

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

export type PhaseKey = 'phase7Ventures' | 'phase8Consequences' | 'phase9Production';

/** Where a phase state lives. The Supabase implementation sits in `characterStore.ts`. */
export interface PhaseAuthorityStore {
  /** Whole save blob, used to derive cross-phase context. */
  readBlob(): Promise<Record<string, unknown>>;
  /** Atomically replace `key` when its stored revision still equals `prevRevision` (null when absent). */
  compareAndSwap(key: PhaseKey, prevRevision: number | null, next: unknown): Promise<boolean>;
  characterId: string;
  cityId: CityId;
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

export interface PhaseSpec<S extends PhaseState, Req extends { characterId: string; schema: string }, Res extends PhaseResult<S>> {
  key: PhaseKey;
  schema: string;
  createInitial(characterId: string, cityId: CityId): S;
  apply(state: S, req: Req): Res;
  /** Server-side rewrite of the request before it is applied (identity, derived context). */
  prepare(req: Req, state: S, blob: Record<string, unknown>): Req;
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

async function loadOrInit<S extends PhaseState, Req extends { characterId: string; schema: string }, Res extends PhaseResult<S>>(
  spec: PhaseSpec<S, Req, Res>,
  store: PhaseAuthorityStore,
): Promise<{ state: S; blob: Record<string, unknown> }> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const blob = await store.readBlob();
    const stored = readStored<S>(blob, spec);
    if (stored) return { state: stored, blob };

    const initial = spec.createInitial(store.characterId, store.cityId);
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

export async function loadPhaseState<S extends PhaseState, Req extends { characterId: string; schema: string }, Res extends PhaseResult<S>>(
  spec: PhaseSpec<S, Req, Res>,
  store: PhaseAuthorityStore,
): Promise<S> {
  return (await loadOrInit(spec, store)).state;
}

export async function applyPhaseAction<S extends PhaseState, Req extends { characterId: string; schema: string }, Res extends PhaseResult<S>>(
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
      { ...(rawRequest as unknown as Req), schema: spec.schema, characterId: state.characterId },
      state,
      blob,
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
  createInitial: (characterId, cityId) => createInitialVenturesState(characterId, cityId),
  apply: applyPhase7ActionLocal,
  prepare: (req, _state, blob) => ({ ...req, context: deriveVenturesContext(blob) }),
};

export const PHASE8_SPEC: PhaseSpec<ConsequencesState, Phase8ActionRequest, Phase8ActionResult> = {
  key: 'phase8Consequences',
  schema: PHASE8_CONSEQUENCES_SCHEMA,
  createInitial: (characterId, cityId) => createInitialConsequencesState(characterId, cityId),
  apply: applyPhase8ActionLocal,
  prepare: (req) => req,
};

export const PHASE9_SPEC: PhaseSpec<ProductionState, Phase9ActionRequest, Phase9ActionResult> = {
  key: 'phase9Production',
  schema: PHASE9_PRODUCTION_SCHEMA,
  createInitial: (characterId, cityId) => createInitialProductionState(characterId, cityId),
  apply: applyPhase9ActionLocal,
  prepare: (req) => req,
};
