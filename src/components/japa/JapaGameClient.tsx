'use client';

import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import { createJapaProductionBridge, type JapaPlatformBridge, type JapaTrcIdentity } from '@/lib/japa/bridge';
import { TrcJapaHostAdapter } from '@/lib/japa/trcHostAdapter';
import { TrcPhase2HostPort } from '@/lib/japa/trcPhase2HostPort';
import { TrcPhase3HostPort } from '@/lib/japa/trcPhase3HostPort';
import { TrcPhase4HostPort } from '@/lib/japa/trcPhase4HostPort';
import { TrcPhase5HostPort } from '@/lib/japa/trcPhase5HostPort';
import { TrcPhase6HostPort } from '@/lib/japa/trcPhase6HostPort';
import { TrcPhase7HostPort } from '@/lib/japa/trcPhase7HostPort';
import { TrcPhase8HostPort } from '@/lib/japa/trcPhase8HostPort';
import { TrcPhase9HostPort } from '@/lib/japa/trcPhase9HostPort';
import { JapaDeviceGate } from './JapaDeviceGate';
import { JapaErrorBoundary } from './JapaErrorBoundary';
import { JapaLoadingScreen } from './JapaStageScreens';

const JapaWorldModule = dynamic(
  () => import('@/games/japa/studio/JapaWorldModule').then((mod) => mod.JapaWorldModule),
  {
    ssr: false,
    loading: () => <JapaLoadingScreen />,
  },
);

/** Default adult age until TRC supplies a verified date of birth; Phase 4/5 ports require >= 18. */
const DEFAULT_ADULT_AGE = 26;

function MountedJapaModule({
  identity,
  bridge,
  hostAdapter,
}: {
  identity: JapaTrcIdentity;
  bridge: JapaPlatformBridge;
  hostAdapter: TrcJapaHostAdapter;
}) {
  // Host ports read local storage, so build them only once the device gate has passed.
  const ports = useMemo(() => {
    const id = hostAdapter.getAuthenticatedIdentity();
    const saved = hostAdapter.loadPlayerState();
    const characterId = id.playerCharacterId;
    const cityId = saved?.cityId ?? 'lagos';
    const displayName = identity.displayName || identity.username;
    return {
      phase2HostPort: new TrcPhase2HostPort(identity, bridge, characterId, cityId, saved?.timeOfDay ?? 16.2),
      phase3HostPort: new TrcPhase3HostPort(
        identity,
        bridge,
        characterId,
        displayName,
        cityId,
        saved?.playerCharacterPreset,
      ),
      phase4HostPort: new TrcPhase4HostPort(identity, bridge, characterId, cityId, DEFAULT_ADULT_AGE),
      phase5HostPort: new TrcPhase5HostPort(identity, bridge, characterId, displayName, cityId, DEFAULT_ADULT_AGE),
      phase6HostPort: new TrcPhase6HostPort(identity, bridge, characterId, cityId),
      phase7HostPort: new TrcPhase7HostPort(identity, bridge, characterId, cityId),
      phase8HostPort: new TrcPhase8HostPort(identity, bridge, characterId, cityId),
      phase9HostPort: new TrcPhase9HostPort(identity, bridge, characterId, cityId),
    };
  }, [identity, bridge, hostAdapter]);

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
          <MountedJapaModule identity={identity} bridge={bridge} hostAdapter={hostAdapter} />
        </JapaDeviceGate>
      </JapaErrorBoundary>
    </div>
  );
}
