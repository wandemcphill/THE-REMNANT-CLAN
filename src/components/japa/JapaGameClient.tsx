'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo } from 'react';
import { createJapaProductionBridge, type JapaTrcIdentity } from '@/lib/japa/bridge';
import { TrcJapaHostAdapter } from '@/lib/japa/trcHostAdapter';
import { TrcPhase2HostPort } from '@/lib/japa/trcPhase2HostPort';
import { TrcPhase3HostPort } from '@/lib/japa/trcPhase3HostPort';
import { TrcPhase4HostPort } from '@/lib/japa/trcPhase4HostPort';
import { TrcPhase5HostPort } from '@/lib/japa/trcPhase5HostPort';
import { TrcPhase6HostPort } from '@/lib/japa/trcPhase6HostPort';
import { TrcPhase7HostPort } from '@/lib/japa/trcPhase7HostPort';
import { TrcPhase8HostPort } from '@/lib/japa/trcPhase8HostPort';
import { TrcPhase9HostPort } from '@/lib/japa/trcPhase9HostPort';
import { TrcQuestHostPort } from '@/lib/japa/trcQuestHostPort';
import { reportJapaEvent } from '@/lib/japa/telemetry';
import { JapaDeviceGate } from './JapaDeviceGate';
import { JapaErrorBoundary } from './JapaErrorBoundary';
import { JapaLoadingScreen } from './JapaStageScreens';
import { useLiveGamePresence } from '@/components/games/LiveGamePresence';

const JapaWorldModule = dynamic(
  () => import('@/games/japa/studio/JapaWorldModule').then((mod) => mod.JapaWorldModule),
  {
    ssr: false,
    loading: () => <JapaLoadingScreen />,
  },
);

function MountedJapaModule({
  identity,
  hostAdapter,
}: {
  identity: JapaTrcIdentity;
  hostAdapter: TrcJapaHostAdapter;
}) {
  useLiveGamePresence("japa", true);
  // Host ports read local storage, so build them only once the device gate has passed.
  const ports = useMemo(() => {
    const id = hostAdapter.getAuthenticatedIdentity();
    const saved = hostAdapter.loadPlayerState();
    const characterId = id.playerCharacterId;
    const cityId = saved?.cityId ?? 'lagos';
    const displayName = identity.displayName || identity.username;
    // Every phase is held by the TRC server. The member's real age is read there from their locked date of birth.
    return {
      phase2HostPort: new TrcPhase2HostPort(characterId, cityId, saved?.timeOfDay ?? 16.2),
      phase3HostPort: new TrcPhase3HostPort(characterId, displayName, cityId, saved?.playerCharacterPreset),
      phase4HostPort: new TrcPhase4HostPort(characterId, cityId),
      phase5HostPort: new TrcPhase5HostPort(characterId, displayName, cityId),
      phase6HostPort: new TrcPhase6HostPort(characterId, cityId),
      phase7HostPort: new TrcPhase7HostPort(characterId, cityId),
      phase8HostPort: new TrcPhase8HostPort(characterId, cityId),
      phase9HostPort: new TrcPhase9HostPort(characterId, cityId),
      questHostPort: new TrcQuestHostPort(),
    };
  }, [identity, hostAdapter]);
  useEffect(() => {
    // The module bundle has loaded and mounted.
    reportJapaEvent('module_loaded');
  }, []);
  return <JapaWorldModule hostAdapter={hostAdapter} {...ports} />;
}

export function JapaGameClient({
  trcUserId,
  username,
  displayName,
}: {
  trcUserId: string;
  username: string;
  displayName: string;
}) {
  const identity = useMemo<JapaTrcIdentity>(
    () => ({
      trcUserId,
      username,
      displayName,
      isAuthenticatedByTRC: true,
    }),
    [trcUserId, username, displayName],
  );
  const bridge = useMemo(() => createJapaProductionBridge(identity), [identity]);
  const hostAdapter = useMemo(() => new TrcJapaHostAdapter(identity, bridge), [identity, bridge]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#121417]">
      <JapaErrorBoundary>
        <JapaDeviceGate>
          <MountedJapaModule identity={identity} hostAdapter={hostAdapter} />
        </JapaDeviceGate>
      </JapaErrorBoundary>
    </div>
  );
}
