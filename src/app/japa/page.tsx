import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { JapaGameClient } from '@/components/japa/JapaGameClient';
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
  const { data: profile } = await supabase
    .from('profiles')
    .select('username, display_name')
    .eq('id', user.id)
    .maybeSingle();

  const username = profile?.username || 'member';
  const displayName = profile?.display_name || username;

  return (
    <JapaGameClient trcUserId={user.id} username={username} displayName={displayName} />
  );
}
