import { NextResponse } from 'next/server';
import { MAX_BODY_BYTES, errorResponse, initFor } from '@/lib/japa/server/phaseRoute';
import { claimQuestReward } from '@/lib/japa/server/questAuthority';
import { createSupabasePhaseStore, requireAuthoritativeSession } from '@/lib/japa/server/session';

/** Claims a quest reward once. The reward amount comes from the quest catalogue, not the request. */
export async function POST(request: Request) {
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
    return NextResponse.json({ result: await claimQuestReward(store, body) });
  } catch (err) {
    return errorResponse(err);
  }
}