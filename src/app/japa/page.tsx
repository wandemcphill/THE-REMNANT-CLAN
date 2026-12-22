import type { Metadata } from 'next';
import { JapaGameClient } from '@/components/japa/JapaGameClient';
import {
  JapaAgeConflictScreen,
  JapaAgeGate,
  JapaSuspendedScreen,
  JapaUnderageScreen,
} from '@/components/japa/JapaAgeGate';
import { PublicGamePreviewPage } from '@/components/games/PublicGamePreviewPage';
import { createServiceRoleClient } from '@/lib/automation-auth';
import { getAccountAgeStatus, syncCentralDobToLegacyJapa } from '@/lib/age';
import { activeSuspensionEnd, ageStatusFor } from '@/lib/japa/server/session';
import { createClient, getServerAuthUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'JAPA | The Remnant Clan',
  description: 'JAPA — TRC’s 18+ 3D living world across Lagos, London, and Atlanta. Preview features publicly; adult gameplay requires TRC sign-in and one-time 18+ confirmation.',
};

export default async function JapaPage() {
  const user = await getServerAuthUser();
  // Publicly explorable game preview for guests without forcing registration or DOB collection
  if (!user) {
    return <PublicGamePreviewPage game="japa" returnPath="/japa" />;
  }

  const supabase = await createClient();
  const [{ data: profile }, { data: player }] = await Promise.all([
    supabase.from('profiles').select('username, display_name').eq('id', user.id).maybeSingle(),
    supabase.from('japa_players').select('date_of_birth, suspended_until').eq('trc_user_id', user.id).maybeSingle(),
  ]);

  // JAPA gameplay remains strictly 18+, routed through the canonical central TRC age service
  // so existing Connections or JAPA DOB records are reused automatically without asking twice.
  if (createServiceRoleClient()) {
    const central = await getAccountAgeStatus(user.id);
    if (central.requiresReconciliation) return <JapaAgeConflictScreen />;
    // JAPA's character-access policy needs a real DOB, not only a threshold 18+ click-through.
    if (!central.attested || central.ageYears === null) return <JapaAgeGate />;
    if (!central.isAdult) return <JapaUnderageScreen />;
    if (!player?.date_of_birth) {
      await syncCentralDobToLegacyJapa(user.id);
    }
  } else {
    const age = ageStatusFor((player?.date_of_birth as string | null | undefined) ?? null);
    if (!age.attested) return <JapaAgeGate />;
    if (!age.adult) return <JapaUnderageScreen />;
  }

  const suspendedUntil = activeSuspensionEnd(player?.suspended_until as string | null | undefined);
  if (suspendedUntil) return <JapaSuspendedScreen until={suspendedUntil} />;

  const username = profile?.username || 'member';
  const displayName = profile?.display_name || username;

  return <JapaGameClient trcUserId={user.id} username={username} displayName={displayName} />;
}
