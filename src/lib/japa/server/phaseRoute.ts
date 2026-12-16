import { NextResponse } from 'next/server';
import {
  PhaseAuthorityError,
  applyPhaseAction,
  loadPhaseState,
  type PhaseSpec,
} from './phaseAuthority';
import { createSupabasePhaseStore, requireAuthoritativeSession } from './session';

const MAX_BODY_BYTES = 16 * 1024;

function errorResponse(err: unknown) {
  if (err instanceof PhaseAuthorityError) {
    const status = err.code === 'INVALID_REQUEST' ? 400 : 409;
    return NextResponse.json({ error: err.message, code: err.code }, { status });
  }
  console.error('[JAPA] phase authority failure', err);
  return NextResponse.json({ error: 'JAPA could not save right now', code: 'AUTHORITY_FAILED' }, { status: 500 });
}

type Base = { characterId: string; schema: string };
type AnyState = { schema: string; revision: number; characterId: string };
type AnyResult<S extends AnyState> = {
  ok: boolean;
  state: S;
  authorityMode: 'local_predictive' | 'trc_authoritative';
};

/** GET returns the authoritative state; POST applies one action and returns the result. */
export function createPhaseRoutes<S extends AnyState, Req extends Base, Res extends AnyResult<S>>(
  spec: PhaseSpec<S, Req, Res>,
) {
  return {
    async GET() {
      const session = await requireAuthoritativeSession();
      if ('error' in session) return session.error;
      try {
        const store = createSupabasePhaseStore(session.svc, session.characterId, session.cityId);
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
        const store = createSupabasePhaseStore(session.svc, session.characterId, session.cityId);
        const result = await applyPhaseAction(spec, store, body);
        return NextResponse.json({ result });
      } catch (err) {
        return errorResponse(err);
      }
    },
  };
}
