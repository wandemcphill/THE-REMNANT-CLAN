import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleClient } from '@/lib/automation-auth';
import { createClient } from '@/lib/supabase/server';
import { getAccountAgeStatus, syncCentralDobToLegacyJapa } from '@/lib/age';
import type { CityId } from '@/games/japa/studio/contracts/types';
import { computeAgeYears, isAdultDateOfBirth } from './age';
import type { PhaseAuthorityStore, PhaseInitContext, PhaseKey } from './phaseAuthority';

type UserClient = Awaited<ReturnType<typeof createClient>>;

export interface JapaAgeStatus {
  attested: boolean;
  adult: boolean;
  ageYears: number | null;
  requiresReconciliation?: boolean;
}

export type JapaGateFailure = { error: NextResponse };

function failure(status: number, code: string, message: string): JapaGateFailure {
  return { error: NextResponse.json({ error: message, code }, { status }) };
}

/** Signed-in user plus their JAPA player row, created on first use. */
export async function requireJapaPlayer(supabase: UserClient) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return failure(401, 'UNAUTHENTICATED', 'Sign in required');

  let player = await supabase
    .from('japa_players')
    .select('id, trc_user_id, date_of_birth, suspended_until')
    .eq('trc_user_id', user.id)
    .maybeSingle();
  if (player.error) return failure(500, 'PLAYER_LOAD_FAILED', player.error.message);

  if (!player.data) {
    const inserted = await supabase
      .from('japa_players')
      .insert({ trc_user_id: user.id })
      .select('id, trc_user_id, date_of_birth, suspended_until')
      .single();
    if (inserted.error) return failure(500, 'PLAYER_CREATE_FAILED', inserted.error.message);
    player = inserted;
  }

  return { user, player: player.data! };
}

/** The end of an active staff suspension, or null when the member is free to play. */
export function activeSuspensionEnd(suspendedUntil: string | null | undefined, now = new Date()): string | null {
  if (!suspendedUntil) return null;
  const end = new Date(suspendedUntil);
  return Number.isFinite(end.getTime()) && end.getTime() > now.getTime() ? end.toISOString() : null;
}

export function ageStatusFor(dateOfBirth: string | null | undefined, now = new Date()): JapaAgeStatus {
  if (!dateOfBirth) return { attested: false, adult: false, ageYears: null };
  return {
    attested: true,
    adult: isAdultDateOfBirth(dateOfBirth, now),
    ageYears: computeAgeYears(dateOfBirth, now),
  };
}

/** Same as `requireJapaPlayer`, routing 18+ eligibility through the central TRC account age service. */
export async function requireAdultJapaPlayer(supabase: UserClient) {
  const gate = await requireJapaPlayer(supabase);
  if ('error' in gate) return gate;

  // Query canonical TRC account age service when service role is configured (reconciles legacy Connections + JAPA DOBs)
  let age: JapaAgeStatus;
  if (createServiceRoleClient()) {
    const central = await getAccountAgeStatus(gate.user.id);
    if (central.requiresReconciliation) {
      return failure(
        403,
        'AGE_CONFLICT_PENDING_REVIEW',
        'Your date-of-birth records conflict across TRC features and are awaiting staff review.',
      );
    }
    if (central.attested && !gate.player.date_of_birth) {
      // Backwards-compatibly mirror central DOB into japa_players so japa_characters_own RLS succeeds seamlessly
      await syncCentralDobToLegacyJapa(gate.user.id);
    }
    age = {
      attested: central.attested,
      adult: central.isAdult,
      ageYears: central.ageYears,
      requiresReconciliation: central.requiresReconciliation,
    };
  } else {
    age = ageStatusFor(gate.player.date_of_birth as string | null);
  }

  if (!age.attested || age.ageYears === null) {
    return failure(403, 'AGE_REQUIRED', 'JAPA needs your date of birth to complete adult character access. Confirm it once on the JAPA page.');
  }
  if (!age.adult) return failure(403, 'UNDERAGE', 'JAPA is for adults aged 18 or over');
  if (activeSuspensionEnd(gate.player.suspended_until as string | null)) {
    return failure(403, 'SUSPENDED', 'Your JAPA access is paused');
  }
  return { ...gate, ageYears: age.ageYears as number };
}

/** Adult player, their character row (created if needed) and a service-role client for authoritative writes. */
export async function requireAuthoritativeSession() {
  const supabase = await createClient();
  const gate = await requireAdultJapaPlayer(supabase);
  if ('error' in gate) return gate;

  const profile = await supabase
    .from('profiles')
    .select('username, display_name')
    .eq('id', gate.user.id)
    .maybeSingle();
  const displayName = String(profile.data?.display_name || profile.data?.username || 'Traveller').slice(0, 80);

  const svc = createServiceRoleClient();
  if (!svc) return failure(503, 'AUTHORITY_UNAVAILABLE', 'JAPA server authority is not configured');

  const existing = await svc
    .from('japa_characters')
    .select('id, city_id')
    .eq('player_id', gate.player.id)
    .maybeSingle();
  if (existing.error) return failure(500, 'CHARACTER_LOAD_FAILED', existing.error.message);

  let character = existing.data;
  if (!character) {
    const inserted = await svc
      .from('japa_characters')
      .insert({ player_id: gate.player.id })
      .select('id, city_id')
      .single();
    if (inserted.error) {
      // A concurrent request may have created it first.
      const retry = await svc
        .from('japa_characters')
        .select('id, city_id')
        .eq('player_id', gate.player.id)
        .maybeSingle();
      if (retry.error || !retry.data) {
        return failure(500, 'CHARACTER_CREATE_FAILED', inserted.error.message);
      }
      character = retry.data;
    } else {
      character = inserted.data;
    }
  }

  return {
    user: gate.user,
    playerId: gate.player.id as string,
    ageYears: gate.ageYears,
    displayName,
    characterId: character.id as string,
    cityId: (character.city_id as CityId) ?? ('lagos' as CityId),
    svc,
  };
}

export function createSupabasePhaseStore(svc: SupabaseClient, init: PhaseInitContext): PhaseAuthorityStore {
  const { characterId } = init;
  return {
    init,
    async readBlob() {
      const { data, error } = await svc
        .from('japa_characters')
        .select('save_blob')
        .eq('id', characterId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const blob = data?.save_blob;
      return blob && typeof blob === 'object' && !Array.isArray(blob) ? (blob as Record<string, unknown>) : {};
    },
    async compareAndSwap(key: PhaseKey, prevRevision, next) {
      const { data, error } = await svc.rpc('japa_cas_phase_state', {
        p_character_id: characterId,
        p_key: key,
        p_prev_revision: prevRevision,
        p_next: next,
      });
      if (error) throw new Error(error.message);
      return data === true;
    },
  };
}
