'use client';

import { useEffect, useRef, useState } from 'react';
import type { JapaPlatformBridge } from '@/lib/japa/bridge';
import { listAvailableStartCities } from '@/lib/japa/cities';
import { ProofSceneController, type ProofHudState } from './ProofSceneController';

const DEFAULT_FEMALE = 'japa.character.ara_adult_female_01';
const DEFAULT_MALE = 'japa.character.ara_adult_male_01';

export function JapaProofGame({ bridge }: { bridge: JapaPlatformBridge }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<ProofSceneController | null>(null);
  const [hud, setHud] = useState<ProofHudState | null>(null);
  const [saveMsg, setSaveMsg] = useState('Bootstrapping…');
  const [cityId, setCityId] = useState('lagos');
  const [characterAssetId, setCharacterAssetId] = useState(DEFAULT_FEMALE);
  const [displayName, setDisplayName] = useState(bridge.getIdentity().displayName);
  const cities = listAvailableStartCities();

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;

    (async () => {
      setSaveMsg('Ensuring JAPA player…');
      const player = await bridge.ensurePlayer();
      if (cancelled) return;
      if (player.status !== 'success') {
        setSaveMsg(player.errorMessage || 'Could not map TRC user to JAPA player');
        return;
      }

      const loaded = await bridge.loadCharacter();
      if (cancelled) return;
      let startCity = cityId;
      let startAsset = characterAssetId;
      let startName = displayName;
      let pose: { x: number; y: number; z: number; yaw: number; inInterior?: boolean } | null =
        null;

      if (loaded.status === 'success' && loaded.data) {
        startCity = loaded.data.cityId || startCity;
        startAsset = loaded.data.characterAssetId || startAsset;
        startName = loaded.data.displayName || startName;
        pose = {
          ...loaded.data.position,
          inInterior: Boolean(loaded.data.saveBlob?.inInterior),
        };
        setCityId(startCity);
        setCharacterAssetId(startAsset);
        setDisplayName(startName);
        setSaveMsg(`Loaded character ${loaded.data.characterId.slice(0, 8)}…`);
      } else {
        setSaveMsg('No save yet — new Phase 0 proof character');
      }

      if (cancelled || !hostRef.current) return;
      const controller = new ProofSceneController(hostRef.current, {
        cityId: startCity,
        characterAssetId: startAsset,
        onHud: setHud,
      });
      controllerRef.current = controller;
      if (pose) controller.applySavePose(pose);
    })();

    return () => {
      cancelled = true;
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
    // Mount once per bridge identity
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge]);

  async function handleSave() {
    const pose = controllerRef.current?.getSavePose();
    if (!pose) return;
    setSaveMsg('Saving…');
    const result = await bridge.saveCharacter({
      displayName,
      cityId: pose.cityId || cityId,
      characterAssetId: pose.characterAssetId || characterAssetId,
      appearance: { sexPreset: characterAssetId.includes('female') ? 'female' : 'male' },
      position: {
        x: pose.x,
        y: pose.y,
        z: pose.z,
        yaw: pose.yaw,
      },
      saveBlob: {
        inInterior: pose.inInterior,
        phase: '0',
        proof: true,
      },
    });
    if (result.status === 'success' && result.data) {
      setSaveMsg(`Saved ${result.data.updatedAt}`);
    } else {
      setSaveMsg(result.errorMessage || 'Save failed');
    }
  }

  return (
    <div className="relative h-full w-full bg-neutral-950 text-neutral-100">
      <div ref={hostRef} className="absolute inset-0" data-testid="japa-proof-canvas-host" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-start justify-between gap-3 p-3">
        <div className="pointer-events-auto max-w-md rounded-xl bg-black/70 px-3 py-2 text-xs backdrop-blur">
          <div className="font-semibold tracking-wide">JAPA · Phase 0 proof</div>
          <div className="mt-1 text-neutral-300">
            TRC: {bridge.getIdentity().username} · City: {hud?.cityId || cityId}
          </div>
          <div className="mt-1 text-neutral-400">{hud?.status || '…'}</div>
          <div className="mt-1 text-amber-200/90">{saveMsg}</div>
        </div>

        <div className="pointer-events-auto flex flex-col gap-2 rounded-xl bg-black/70 p-3 text-xs backdrop-blur">
          <label className="flex flex-col gap-1">
            Display name
            <input
              className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1">
            Start city (available only)
            <select
              className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1"
              value={cityId}
              onChange={(e) => setCityId(e.target.value)}
            >
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.displayName}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            Ara character
            <select
              className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1"
              value={characterAssetId}
              onChange={(e) => setCharacterAssetId(e.target.value)}
            >
              <option value={DEFAULT_FEMALE}>Adult female (Ara)</option>
              <option value={DEFAULT_MALE}>Adult male (Ara)</option>
            </select>
          </label>
          <button
            type="button"
            className="rounded bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500"
            onClick={() => void handleSave()}
          >
            Save character
          </button>
          <p className="max-w-[14rem] text-[10px] leading-snug text-neutral-400">
            Visual quality PARTIAL until Google AI Studio export. Ara CC0 characters · Three.js
            interim.
          </p>
        </div>
      </div>
    </div>
  );
}
