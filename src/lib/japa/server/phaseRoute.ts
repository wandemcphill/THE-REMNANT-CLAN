import { NextResponse } from 'next/server';
import {
  PhaseAuthorityError,
  applyPhaseAction,
  loadPhaseState,
  type PhaseSpec,
} from './phaseAuthority';
import type { PhaseInitContext } from './phaseAuthority';
import { createSupabasePhaseStore, requireAuthoritativeSession } from './session';

export const MAX_BODY_BYTES = 16 * 1024;

export function errorResponse(err: unknown) {
  if (err instanceof PhaseAuthorityError) {
    const status = err.code === 'INVALID_REQUEST' ? 400 : 409;
    return NextResponse.json({ error: err.message, code: err.code }, { status });
  }
  console.error('[JAPA] phase authority failure', err);
  return NextResponse.json({ error: 'JAPA could not save right now', code: 'AUTHORITY_FAILED' }, { status: 500 });
}

type Session = Exclude<Awaited<ReturnType<typeof requireAuthoritativeSession>>, { error: unknown }>;

/** Start values a first-time GET may suggest. Both are validated; neither is trusted for anything else. */
export function initFor(session: Session, request?: Request): PhaseInitContext {
  const init: PhaseInitContext = {
    characterId: session.characterId,
    cityId: session.cityId,
    ageYears: session.ageYears,
    displayName: session.displayName,
  };
  if (!request) return init;
  const params = new URL(request.url).searchParams;
  const timeOfDay = Number(params.get('timeOfDay'));
  if (params.get('timeOfDay') !== null && Number.isFinite(timeOfDay) && timeOfDay >= 0 && timeOfDay < 24) {
    init.timeOfDay = timeOfDay;
  }
  const preset = params.get('preset');
  if (preset && /^[a-z0-9_]{1,40}$/.test(preset)) init.appearancePreset = preset;
  return init;
}

type Base = object;
type AnyState = { schema: string; revision: number; characterId: string };
type AnyResult<S extends AnyState> = {
  ok: boolean;
  state: S;
  authorityMode: 'local_predictive' | 'trc_authoritative';
};

/** GET returns the authoritative state; POST applies one action and returns the result. */
export interface PhaseRouteOptions<Res> {
  /** Runs after an action was applied. Failures here are logged and never fail the player's action. */
  afterApply?: (context: { session: Session; body: unknown; result: Res }) => Promise<void>;
}

export function createPhaseRoutes<S extends AnyState, Req extends Base, Res extends AnyResult<S>>(
  spec: PhaseSpec<S, Req, Res>,
  options: PhaseRouteOptions<Res> = {},
) {
  return {
    async GET(request?: Request) {
      const session = await requireAuthoritativeSession();
      if ('error' in session) return session.error;
      try {
        const store = createSupabasePhaseStore(session.svc, initFor(session, request));
        const state = await loadPhaseState(spec, store);
        return NextResponse.json({ state, authorityMode: 'trc_authoritative' });
      } catch (err) {
        return errorResponse(err);
      }
    },

    async POST(request: Request) {
      const session = await requireAuthoritativeSession();
      if ('error' in session) return session.error;

      const text = await request.text().catch(() => '');
      if (text.length > MAX_BODY_BYTES) {
        return NextResponse.json({ error: 'Request too large', code: 'INVALID_REQUEST' }, { status: 413 });
      }
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return NextResponse.json({ error: 'Invalid JSON body', code: 'INVALID_REQUEST' }, { status: 400 });
      }

      try {
        const store = createSupabasePhaseStore(session.svc, initFor(session));
        const result = await applyPhaseAction(spec, store, body);
        if (options.afterApply) {
          try {
            await options.afterApply({ session, body, result });
          } catch (hookError) {
            console.error('[JAPA] after-apply hook failed', hookError);
          }
        }
        return NextResponse.json({ result });
      } catch (err) {
        return errorResponse(err);
      }
    },
  };
}
