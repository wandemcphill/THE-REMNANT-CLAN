import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { validateDateOfBirth } from '@/lib/japa/server/age';
import { ageStatusFor, requireJapaPlayer } from '@/lib/japa/server/session';

/** Whether the signed-in member has confirmed they are 18 or over. Never returns the date itself. */
export async function GET() {
  const supabase = await createClient();
  const gate = await requireJapaPlayer(supabase);
  if ('error' in gate) return gate.error;
  return NextResponse.json(ageStatusFor(gate.player.date_of_birth as string | null));
}

/**
 * One-time, self-declared date of birth. It is stored server-side and locked: it cannot be
 * changed afterwards, and an under-18 date is stored too so it cannot simply be re-entered.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const gate = await requireJapaPlayer(supabase);
  if ('error' in gate) return gate.error;

  const current = ageStatusFor(gate.player.date_of_birth as string | null);
  if (current.attested) {
    return NextResponse.json(
      { error: 'Your date of birth is already confirmed', code: 'AGE_LOCKED', ...current },
      { status: 409 },
    );
  }

  const body = await request.json().catch(() => null);
  const checked = validateDateOfBirth(
    body && typeof body === 'object' ? (body as { dateOfBirth?: unknown }).dateOfBirth : undefined,
  );

  if (!checked.ok && checked.code !== 'underage') {
    return NextResponse.json({ error: 'Enter a valid date of birth', code: checked.code }, { status: 400 });
  }

  const dateOfBirth = checked.dateOfBirth;
  const saved = await supabase
    .from('japa_players')
    .update({ date_of_birth: dateOfBirth })
    .eq('id', gate.player.id)
    .is('date_of_birth', null)
    .select('date_of_birth')
    .maybeSingle();
  if (saved.error) {
    return NextResponse.json({ error: 'Could not save your date of birth', code: 'AGE_SAVE_FAILED' }, { status: 500 });
  }
  if (!saved.data) {
    return NextResponse.json({ error: 'Your date of birth is already confirmed', code: 'AGE_LOCKED' }, { status: 409 });
  }

  const status = ageStatusFor(saved.data.date_of_birth as string);
  if (!status.adult) {
    return NextResponse.json(
      { error: 'JAPA is for adults aged 18 or over', code: 'UNDERAGE', ...status },
      { status: 403 },
    );
  }
  return NextResponse.json(status);
}
