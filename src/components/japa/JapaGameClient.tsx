'use client';

import dynamic from 'next/dynamic';
import { useMemo } from 'react';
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

const JapaWorldModule = dynamic(
  () => import('@/games/japa/studio/JapaWorldModule').then((mod) => mod.JapaWorldModule),
  {
    ssr: false,
    loading: () => (
      <div className="grid h-full place-items-center bg-neutral-950 text-sm text-neutral-200">
        Opening JAPA…
      </div>
    ),
  },
);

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

  const phase2HostPort = useMemo(() => {
    const id = hostAdapter.getAuthenticatedIdentity();
    const saved = hostAdapter.loadPlayerState();
    return new TrcPhase2HostPort(
      identity,
      bridge,
      id.playerCharacterId,
      saved?.cityId ?? 'lagos',
      saved?.timeOfDay ?? 16.2,
    );
  }, [identity, bridge, hostAdapter]);

  const phase3HostPort = useMemo(() => {
    const id = hostAdapter.getAuthenticatedIdentity();
    const saved = hostAdapter.loadPlayerState();
    return new TrcPhase3HostPort(
      identity,
      bridge,
      id.playerCharacterId,
      identity.displayName || identity.username,
      saved?.cityId ?? 'lagos',
      saved?.playerCharacterPreset,
    );
  }, [identity, bridge, hostAdapter]);

  const phase4HostPort = useMemo(() => {
    const id = hostAdapter.getAuthenticatedIdentity();
    const saved = hostAdapter.loadPlayerState();
    return new TrcPhase4HostPort(
      identity,
      bridge,
      id.playerCharacterId,
      saved?.cityId ?? 'lagos',
      26,
    );
  }, [identity, bridge, hostAdapter]);

  const phase5HostPort = useMemo(() => {
    const id = hostAdapter.getAuthenticatedIdentity();
    const saved = hostAdapter.loadPlayerState();
    return new TrcPhase5HostPort(
      identity,
      bridge,
      id.playerCharacterId,
      identity.displayName || identity.username,
      saved?.cityId ?? 'lagos',
      26,
    );
  }, [identity, bridge, hostAdapter]);

  const phase6HostPort = useMemo(() => {
    const id = hostAdapter.getAuthenticatedIdentity();
    const saved = hostAdapter.loadPlayerState();
    return new TrcPhase6HostPort(
      identity,
      bridge,
      id.playerCharacterId,
      saved?.cityId ?? 'lagos',
    );
  }, [identity, bridge, hostAdapter]);

  const phase7HostPort = useMemo(() => {
    const id = hostAdapter.getAuthenticatedIdentity();
    const saved = hostAdapter.loadPlayerState();
    return new TrcPhase7HostPort(identity, bridge, id.playerCharacterId, saved?.cityId ?? 'lagos');
  }, [identity, bridge, hostAdapter]);

  const phase8HostPort = useMemo(() => {
    const id = hostAdapter.getAuthenticatedIdentity();
    const saved = hostAdapter.loadPlayerState();
    return new TrcPhase8HostPort(identity, bridge, id.playerCharacterId, saved?.cityId ?? 'lagos');
  }, [identity, bridge, hostAdapter]);

  const phase9HostPort = useMemo(() => {
    const id = hostAdapter.getAuthenticatedIdentity();
    const saved = hostAdapter.loadPlayerState();
    return new TrcPhase9HostPort(identity, bridge, id.playerCharacterId, saved?.cityId ?? 'lagos');
  }, [identity, bridge, hostAdapter]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-neutral-950">
      <JapaWorldModule
        hostAdapter={hostAdapter}
        phase2HostPort={phase2HostPort}
        phase3HostPort={phase3HostPort}
        phase4HostPort={phase4HostPort}
        phase5HostPort={phase5HostPort}
        phase6HostPort={phase6HostPort}
        phase7HostPort={phase7HostPort}
        phase8HostPort={phase8HostPort}
        phase9HostPort={phase9HostPort}
      />
    </div>
  );
}
