import { NextResponse } from 'next/server';
import { MAX_BODY_BYTES } from '@/lib/japa/server/phaseRoute';
import { createSupabasePhaseStore, requireAuthoritativeSession } from '@/lib/japa/server/session';
import { sanitizeTelemetryBatch } from '@/lib/japa/telemetry';
import { initFor } from '@/lib/japa/server/phaseRoute';

/**
 * Optional performance telemetry. Events are stored only for members who switched telemetry on in
 * JAPA settings (default OFF, held by the server). Everyone else gets the same quiet answer, so
 * the response never reveals the consent state.
 */
export async function POST(request: Request) {
  const session = await requireAuthoritativeSession();
  if ('error' in session) return session.error;

  const text = await request.text().catch(() => '');
  if (text.length > MAX_BODY_BYTES) return NextResponse.json({ stored: 0 });

  let body: { sessionId?: unknown; events?: unknown } = {};
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    return NextResponse.json({ stored: 0 });
  }

  const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
  const events = sanitizeTelemetryBatch(body.events);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(sessionId) || events.length === 0) return NextResponse.json({ stored: 0 });

  try {
    const store = createSupabasePhaseStore(session.svc, initFor(session));
    const blob = await store.readBlob();
    const production = blob.phase9Production as { telemetry?: { consented?: unknown } } | undefined;
    if (production?.telemetry?.consented !== true) return NextResponse.json({ stored: 0 });

    const { error } = await session.svc.from('japa_telemetry_events').insert(
      events.map((event) => ({
        player_id: session.playerId,
        session_id: sessionId,
        event_name: event.name,
        props: event.props ?? {},
      })),
    );
    if (error) {
      console.error('[JAPA] telemetry insert failed', error.message);
      return NextResponse.json({ stored: 0 });
    }
    return NextResponse.json({ stored: events.length });
  } catch (err) {
    console.error('[JAPA] telemetry failure', err);
    return NextResponse.json({ stored: 0 });
  }
}