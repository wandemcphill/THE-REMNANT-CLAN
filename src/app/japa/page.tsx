import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { JapaGameClient } from '@/components/japa/JapaGameClient';
import { JapaAgeGate, JapaSuspendedScreen, JapaUnderageScreen } from '@/components/japa/JapaAgeGate';
import { activeSuspensionEnd, ageStatusFor } from '@/lib/japa/server/session';
import { createClient, getServerAuthUser } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'JAPA | The Remnant Clan',
  description: 'JAPA — the living human world, hosted inside The Remnant Clan.',
  // Signed-in members only; nothing here is useful to a search index.
  robots: { index: false, follow: false },
};

export default async function JapaPage() {
  const user = await getServerAuthUser();
  if (!user) redirect('/auth?mode=login&next=/japa');

  const supabase = await createClient();
  const [{ data: profile }, { data: player }] = await Promise.all([
    supabase.from('profiles').select('username, display_name').eq('id', user.id).maybeSingle(),
    supabase.from('japa_players').select('date_of_birth, suspended_until').eq('trc_user_id', user.id).maybeSingle(),
  ]);

  // JAPA is adult-only: the member's locked, self-declared date of birth decides what they see.
  const age = ageStatusFor((player?.date_of_birth as string | null | undefined) ?? null);
  if (!age.attested) return <JapaAgeGate />;
  if (!age.adult) return <JapaUnderageScreen />;
  const suspendedUntil = activeSuspensionEnd(player?.suspended_until as string | null | undefined);
  if (suspendedUntil) return <JapaSuspendedScreen until={suspendedUntil} />;

  const username = profile?.username || 'member';
  const displayName = profile?.display_name || username;

  return <JapaGameClient trcUserId={user.id} username={username} displayName={displayName} />;
}
