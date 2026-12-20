import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/automation-auth';
import { getAccountAgeStatus, recordAgeAttestation, syncCentralDobToLegacyJapa } from '@/lib/age';
import { validateDateOfBirth } from '@/lib/japa/server/age';
import { ageStatusFor, requireJapaPlayer } from '@/lib/japa/server/session';

/**
 * Whether the signed-in member has confirmed they are 18 or over via the central
 * TRC account age service (automatically reusing existing Connections or JAPA DOBs).
 * Never returns the raw date of birth.
 */
export async function GET() {
  const supabase = await createClient();
  const gate = await requireJapaPlayer(supabase);
  if ('error' in gate) return gate.error;

  if (createServiceRoleClient()) {
    const central = await getAccountAgeStatus(gate.user.id);
    if (central.attested && !central.requiresReconciliation && !gate.player.date_of_birth) {
      await syncCentralDobToLegacyJapa(gate.user.id);
    }
    return NextResponse.json({
      attested: central.attested,
      adult: central.isAdult,
      ageYears: central.ageYears,
      requiresReconciliation: central.requiresReconciliation,
      state: central.state,
    });
  }

  return NextResponse.json(ageStatusFor(gate.player.date_of_birth as string | null));
}

/**
 * One-time, self-declared date of birth stored via the central TRC age attestation
 * service and mirrored backwards-compatibly to `japa_players.date_of_birth`.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const gate = await requireJapaPlayer(supabase);
  if ('error' in gate) return gate.error;

  const body = await request.json().catch(() => null);
  const rawDob =
    body && typeof body === 'object' ? (body as { dateOfBirth?: unknown }).dateOfBirth : undefined;

  if (createServiceRoleClient()) {
    const res = await recordAgeAttestation(
      gate.user.id,
      typeof rawDob === 'string' ? rawDob : '',
      'japa',
    );
    if (!res.ok) {
      return NextResponse.json(
        {
          error: res.message,
          code: res.code,
          attested: res.status?.attested ?? false,
          adult: res.status?.isAdult ?? false,
          ageYears: res.status?.ageYears ?? null,
          requiresReconciliation: res.status?.requiresReconciliation ?? false,
        },
        { status: res.httpStatus },
      );
    }
    return NextResponse.json({
      attested: res.status.attested,
      adult: res.status.isAdult,
      ageYears: res.status.ageYears,
      requiresReconciliation: false,
    });
  }

  // Fallback path if service-role key is absent in an isolated local test
  const current = ageStatusFor(gate.player.date_of_birth as string | null);
  if (current.attested) {
    return NextResponse.json(
      { error: 'Your date of birth is already confirmed', code: 'AGE_LOCKED', ...current },
      { status: 409 },
    );
  }

  const checked = validateDateOfBirth(rawDob);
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
