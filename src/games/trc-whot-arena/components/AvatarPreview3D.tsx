/**
 * Interactive 3D Avatar Selection & Customisation Studio (Section 6).
 * Displays all 10 realistic, rigged & animated adult Nigerian Ara 3D human characters
 * with real-time 360-degree Three.js preview, Front/Side/Rear angles, zoom,
 * live skeletal animation previews, and instant material/proportion customisation.
 */

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Check, Loader2, Lock, RotateCw, Sparkles, ZoomIn, ZoomOut } from 'lucide-react';
import {
  loadNigerianAvatar3D,
  type ArticulatedAvatarInstance,
} from '@/games/trc-whot-arena/game/avatars/avatarRig3D';
import {
  NIGERIAN_AVATAR_REGISTRY,
  type AvatarAnimationState,
  type AvatarCustomisationState,
  type NigerianAvatarSpec,
} from '@/lib/games/whot/avatars/registry';
import { PREMIUM_AVATAR_STYLE_PACKS } from '@/lib/games/whot/progression/missionsAndAchievements';
import { detectSoftwareWebGL } from '@/games/trc-whot-arena/game/table/loungeScene3D';

interface AvatarPreview3DProps {
  selectedAvatarId: string;
  customisations: Record<string, AvatarCustomisationState>;
  customisationTokens: number;
  unlockedStylePacks: readonly string[];
  onUnlockStylePack: (packId: string) => string | null;
  onOpenMissions?: () => void;
  onSelectAvatar: (avatarId: string, custom: AvatarCustomisationState) => void;
  onClose: () => void;
}

const PREVIEW_ANIMATIONS: { id: AvatarAnimationState; label: string }[] = [
  { id: 'standing_idle', label: 'Idle' },
  { id: 'walking', label: 'Walk' },
  { id: 'talking', label: 'Talk' },
  { id: 'laughing', label: 'Laugh' },
  { id: 'celebrating', label: 'Celebrate' },
  { id: 'clapping', label: 'Clap' },
  { id: 'disappointed', label: 'Disappointed' },
];

export const AvatarPreview3D: React.FC<AvatarPreview3DProps> = ({
  selectedAvatarId,
  customisations,
  customisationTokens,
  unlockedStylePacks,
  onUnlockStylePack,
  onOpenMissions,
  onSelectAvatar,
  onClose,
}) => {
  const [activeId, setActiveId] = useState(selectedAvatarId);
  const [cultureFilter, setCultureFilter] = useState<'All' | NigerianAvatarSpec['cultureCategory']>('All');
  const [animState, setAnimState] = useState<AvatarAnimationState>('standing_idle');
  const [turntableYaw, setTurntableYaw] = useState(0);
  const [zoomDist, setZoomDist] = useState(3.35);
  const [isLoadingModel, setIsLoadingModel] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tokenMessage, setTokenMessage] = useState<string | null>(null);

  const activeSpec =
    NIGERIAN_AVATAR_REGISTRY.find((a) => a.avatarId === activeId) ?? NIGERIAN_AVATAR_REGISTRY[0];

  const getCustomFor = (spec: NigerianAvatarSpec): AvatarCustomisationState => {
    const saved = customisations[spec.avatarId];
    return (
      saved ?? {
        skinTint: spec.visualPalette.skinHex,
        outfitPrimaryHex: spec.visualPalette.primaryGarmentHex,
        outfitAccentHex: spec.visualPalette.accentHex,
        heightScale: spec.visualPalette.heightScale,
        accessoriesEnabled: true,
      }
    );
  };

  const [draftCustom, setDraftCustom] = useState<AvatarCustomisationState>(() => getCustomFor(activeSpec));

  useEffect(() => {
    setDraftCustom(getCustomFor(activeSpec));
  }, [activeId]);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const yawRef = useRef(turntableYaw);
  const zoomRef = useRef(zoomDist);
  const animRef = useRef(animState);
  const customRef = useRef(draftCustom);
  const avatarInstRef = useRef<ArticulatedAvatarInstance | null>(null);
  const stageGroupRef = useRef<THREE.Group | null>(null);
  const loadGenRef = useRef(0);

  useEffect(() => {
    yawRef.current = turntableYaw;
  }, [turntableYaw]);

  useEffect(() => {
    zoomRef.current = zoomDist;
  }, [zoomDist]);

  useEffect(() => {
    animRef.current = animState;
    avatarInstRef.current?.setAnimationState(animState);
  }, [animState]);

  useEffect(() => {
    customRef.current = draftCustom;
    avatarInstRef.current?.applyCustomisation(draftCustom);
  }, [draftCustom]);

  // Mount Three.js studio turntable stage once
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const isSoftwareGl = detectSoftwareWebGL();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0B0D13');

    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(el.clientWidth, 240) / Math.max(el.clientHeight, 240),
      0.1,
      30
    );
    camera.position.set(0, 1.24, 3.35);

    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(Math.max(el.clientWidth, 240), Math.max(el.clientHeight, 240));
    el.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Balanced warm/cool studio portrait lighting for authentic rich Nigerian skin & textiles
    scene.add(new THREE.HemisphereLight('#B4C9ED', '#2A1D16', 1.05));
    const key = new THREE.DirectionalLight('#FFE7C2', 2.0);
    key.position.set(2.4, 3.8, 3.4);
    scene.add(key);
    const fill = new THREE.DirectionalLight('#CBD9F5', 0.65);
    fill.position.set(-2.5, 2.2, 2.0);
    scene.add(fill);
    const rim = new THREE.DirectionalLight('#F5C542', 0.95);
    rim.position.set(-2.4, 2.6, -2.8);
    scene.add(rim);

    // Sculpted turntable pedestal
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.86, 0.12, 32),
      new THREE.MeshStandardMaterial({ color: '#151822', roughness: 0.35, metalness: 0.45 })
    );
    pedestal.position.y = -0.06;
    const goldRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.78, 0.02, 10, 48),
      new THREE.MeshStandardMaterial({ color: '#F5C542', roughness: 0.22, metalness: 0.9 })
    );
    goldRim.rotation.x = Math.PI / 2;
    goldRim.position.y = 0.005;
    scene.add(pedestal, goldRim);

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);
    stageGroupRef.current = stageGroup;

    // Drag to rotate 360 degrees
    let dragging = false;
    let lastX = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      yawRef.current += dx * 0.012;
      setTurntableYaw(yawRef.current);
    };
    const onUp = () => {
      dragging = false;
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const resizeObs = new ResizeObserver(() => {
      const w = Math.max(el.clientWidth, 240);
      const h = Math.max(el.clientHeight, 240);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObs.observe(el);

    const clock = new THREE.Clock();
    let elapsed = 0;
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;
      stageGroup.rotation.y = THREE.MathUtils.lerp(stageGroup.rotation.y, yawRef.current, 1 - Math.exp(-10 * dt));
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, zoomRef.current, 1 - Math.exp(-8 * dt));
      camera.lookAt(0, 0.94, 0);
      avatarInstRef.current?.update(dt, elapsed);
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      avatarInstRef.current?.dispose();
      avatarInstRef.current = null;
      stageGroupRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
    };
  }, []);

  // Load real Ara 3D human character GLB whenever selected character changes
  useEffect(() => {
    const stage = stageGroupRef.current;
    if (!stage) return;
    const gen = ++loadGenRef.current;
    setIsLoadingModel(true);
    setLoadError(null);

    void loadNigerianAvatar3D(activeSpec, customRef.current, { seated: false, showShadowDisc: true })
      .then((inst) => {
        if (gen !== loadGenRef.current || !stageGroupRef.current) {
          inst.dispose();
          return;
        }
        if (avatarInstRef.current) {
          stageGroupRef.current.remove(avatarInstRef.current.root);
          avatarInstRef.current.dispose();
        }
        inst.setAnimationState(animRef.current);
        inst.applyCustomisation(customRef.current);
        stageGroupRef.current.add(inst.root);
        avatarInstRef.current = inst;
        setIsLoadingModel(false);
      })
      .catch(() => {
        if (gen !== loadGenRef.current) return;
        setIsLoadingModel(false);
        setLoadError('Unable to load 3D character asset. Please retry.');
      });
  }, [activeSpec]);

  const filteredAvatars =
    cultureFilter === 'All'
      ? NIGERIAN_AVATAR_REGISTRY
      : NIGERIAN_AVATAR_REGISTRY.filter((a) => a.cultureCategory === cultureFilter);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#070709] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-6 py-3.5">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-white">
            Nigerian 3D Avatar Showcase
          </h2>
          <p className="text-xs text-slate-400">
            10 adult Nigerian rigged 3D characters · 360° interactive studio preview &amp; live animations
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div
            data-testid="avatar-studio-tokens"
            className="flex items-center gap-1.5 rounded-lg border border-[#2CEAA3]/45 bg-[#0D1E19] px-3 py-1.5 font-mono text-xs font-bold tabular-nums text-[#2CEAA3] whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {customisationTokens} Avatar {customisationTokens === 1 ? 'Token' : 'Tokens'}
          </div>
          <button
            type="button"
            onClick={() => {
              onSelectAvatar(activeSpec.avatarId, draftCustom);
              onClose();
            }}
            className="flex items-center gap-2 rounded-lg bg-[#F5C542] px-4 py-2 text-xs font-bold text-[#070709] transition-transform hover:scale-[1.02] whitespace-nowrap"
          >
            <Check className="h-4 w-4" />
            Confirm {activeSpec.displayName}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap"
          >
            Back to Lobby
          </button>
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
        {/* Left: 10 Adult Nigerian Avatar Roster */}
        <div className="trc-scroll flex flex-col border-b border-white/10 bg-[#0D0F15] p-4 lg:col-span-4 lg:border-b-0 lg:border-r overflow-y-auto">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {(['All', 'Modern Nigerian', 'Yoruba', 'Hausa', 'Igbo'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCultureFilter(cat)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  cultureFilter === cat
                    ? 'bg-[#F5C542] text-[#070709]'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {filteredAvatars.map((av) => {
              const isSelected = av.avatarId === activeSpec.avatarId;
              return (
                <button
                  key={av.avatarId}
                  type="button"
                  onClick={() => setActiveId(av.avatarId)}
                  className={`flex items-center gap-3 rounded-lg border p-3 text-left transition-colors ${
                    isSelected
                      ? 'border-[#F5C542] bg-[#F5C542]/10'
                      : 'border-white/10 bg-[#131620] hover:border-white/25'
                  }`}
                >
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
                    style={{
                      backgroundColor: av.visualPalette.primaryGarmentHex,
                      border: `2px solid ${av.visualPalette.accentHex}`,
                    }}
                  >
                    {av.displayName
                      .split(' ')
                      .map((w) => w[0])
                      .join('')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-white">{av.displayName}</div>
                    <div className="truncate text-xs text-slate-400">
                      {av.cultureCategory} · Age {av.ageYears} ·{' '}
                      {av.outfitCategory === 'traditional' ? 'Traditional' : 'Modern'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Center: Live 360° Three.js Turntable */}
        <div className="relative flex min-h-[320px] flex-col bg-[#0B0D13] lg:col-span-5">
          <div ref={mountRef} data-testid="avatar-3d-canvas" className="h-full w-full flex-1" />

          {isLoadingModel && (
            <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center">
              <div className="flex items-center gap-2 rounded-lg border border-[#F5C542]/40 bg-[#0D0F15] px-3.5 py-2 text-xs font-medium text-[#F5C542]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Loading {activeSpec.displayName} 3D character...
              </div>
            </div>
          )}

          {loadError && (
            <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center">
              <div className="rounded-lg border border-red-500/40 bg-[#1A0D10] px-3.5 py-2 text-xs text-red-200">
                {loadError}
              </div>
            </div>
          )}

          {/* Bottom Camera Angle & Animation Bar */}
          <div className="border-t border-white/10 bg-[#0D0F15] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTurntableYaw(0)}
                  className="rounded border border-white/15 bg-white/5 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10"
                >
                  Front
                </button>
                <button
                  type="button"
                  onClick={() => setTurntableYaw(Math.PI / 2)}
                  className="rounded border border-white/15 bg-white/5 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10"
                >
                  Side
                </button>
                <button
                  type="button"
                  onClick={() => setTurntableYaw(Math.PI)}
                  className="rounded border border-white/15 bg-white/5 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10"
                >
                  Rear
                </button>
                <button
                  type="button"
                  onClick={() => setTurntableYaw((y) => y + Math.PI / 4)}
                  aria-label="Rotate character 45 degrees"
                  className="rounded border border-white/15 bg-white/5 p-1.5 text-slate-200 hover:bg-white/10"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoomDist((z) => Math.max(1.9, z - 0.35))}
                  aria-label="Zoom in"
                  className="rounded border border-white/15 bg-white/5 p-1.5 text-slate-200 hover:bg-white/10"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomDist((z) => Math.min(4.2, z + 0.35))}
                  aria-label="Zoom out"
                  className="rounded border border-white/15 bg-white/5 p-1.5 text-slate-200 hover:bg-white/10"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {PREVIEW_ANIMATIONS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setAnimState(a.id)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    animState === a.id
                      ? 'bg-[#2CEAA3] text-[#070709]'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Cultural Details & Supported Customisation */}
        <div className="trc-scroll flex flex-col gap-4 border-t border-white/10 bg-[#0D0F15] p-5 lg:col-span-3 lg:border-l lg:border-t-0 overflow-y-auto">
          <div>
            <h3 className="font-display text-lg font-bold text-white">{activeSpec.displayName}</h3>
            <p className="mt-0.5 text-xs text-[#F5C542]">{activeSpec.roleSubtitle}</p>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">{activeSpec.culturalNotes}</p>
          </div>

          <div className="border-t border-white/10 pt-3">
            <div className="mb-2 text-xs font-semibold text-slate-200">Skin Tone</div>
            <div className="flex gap-2">
              {activeSpec.supportedCustomisation.skinSwatches.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Skin tone ${hex}`}
                  onClick={() => setDraftCustom((c) => ({ ...c, skinTint: hex }))}
                  className={`h-7 w-7 rounded-full border-2 ${
                    draftCustom.skinTint === hex ? 'border-[#F5C542] scale-110' : 'border-white/20'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-semibold text-slate-200">Primary Attire Colour</div>
            <div className="flex gap-2">
              {activeSpec.supportedCustomisation.outfitPrimarySwatches.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Primary garment color ${hex}`}
                  onClick={() => setDraftCustom((c) => ({ ...c, outfitPrimaryHex: hex }))}
                  className={`h-7 w-7 rounded-md border-2 ${
                    draftCustom.outfitPrimaryHex === hex ? 'border-[#F5C542] scale-110' : 'border-white/20'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-semibold text-slate-200">Embroidery &amp; Trim Accent</div>
            <div className="flex gap-2">
              {activeSpec.supportedCustomisation.outfitAccentSwatches.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Accent color ${hex}`}
                  onClick={() => setDraftCustom((c) => ({ ...c, outfitAccentHex: hex }))}
                  className={`h-7 w-7 rounded-md border-2 ${
                    draftCustom.outfitAccentHex === hex ? 'border-white scale-110' : 'border-white/20'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-200">
              <span>Height Proportion</span>
              <span className="font-mono-num text-[#F5C542]">{Math.round(draftCustom.heightScale * 172)} cm</span>
            </label>
            <input
              type="range"
              min={activeSpec.supportedCustomisation.minHeightScale}
              max={activeSpec.supportedCustomisation.maxHeightScale}
              step={0.01}
              value={draftCustom.heightScale}
              onChange={(e) => setDraftCustom((c) => ({ ...c, heightScale: Number(e.target.value) }))}
              className="w-full accent-[#F5C542]"
            />
          </div>

          <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#131620] px-3 py-2 text-xs text-slate-200">
            <span>Traditional Jewellery &amp; Beads</span>
            <input
              type="checkbox"
              checked={draftCustom.accessoriesEnabled}
              onChange={(e) => setDraftCustom((c) => ({ ...c, accessoriesEnabled: e.target.checked }))}
              className="h-4 w-4 accent-[#F5C542]"
            />
          </label>

          {/* Exclusive Royal Token Attire Packs */}
          <div className="border-t border-white/10 pt-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-[#2CEAA3]">
                <Sparkles className="h-3.5 w-3.5" />
                Royal Token Styles
              </span>
              {onOpenMissions && (
                <button
                  type="button"
                  onClick={onOpenMissions}
                  className="text-[11px] font-semibold text-[#F5C542] hover:underline"
                >
                  Earn Tokens
                </button>
              )}
            </div>

            {tokenMessage && (
              <div
                data-testid="avatar-token-feedback"
                className="mb-2 rounded-lg border border-[#F5C542]/40 bg-[#1A160C] px-2.5 py-1.5 text-[11px] text-[#F5C542]"
              >
                {tokenMessage}
              </div>
            )}

            <div className="space-y-2">
              {PREMIUM_AVATAR_STYLE_PACKS.map((pack) => {
                const isUnlocked = unlockedStylePacks.includes(pack.id);
                const isApplied =
                  draftCustom.outfitPrimaryHex.toLowerCase() === pack.primaryHex.toLowerCase() &&
                  draftCustom.outfitAccentHex.toLowerCase() === pack.accentHex.toLowerCase();

                return (
                  <div
                    key={pack.id}
                    data-testid={`style-pack-${pack.id}`}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 ${
                      isApplied
                        ? 'border-[#2CEAA3] bg-[#0F231E]'
                        : isUnlocked
                        ? 'border-white/15 bg-[#141824]'
                        : 'border-white/10 bg-[#10131C]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-6 w-6 shrink-0 rounded-md border-2"
                        style={{
                          backgroundColor: pack.primaryHex,
                          borderColor: pack.accentHex,
                        }}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-white">{pack.name}</div>
                        <div className="truncate text-[10px] text-slate-400">
                          {pack.heritageLabel}
                        </div>
                      </div>
                    </div>

                    {isUnlocked ? (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftCustom((c) => ({
                            ...c,
                            outfitPrimaryHex: pack.primaryHex,
                            outfitAccentHex: pack.accentHex,
                          }));
                          setTokenMessage(`Applied ${pack.name} to ${activeSpec.displayName}.`);
                        }}
                        className={`shrink-0 rounded px-2.5 py-1 text-[11px] font-bold ${
                          isApplied
                            ? 'bg-[#2CEAA3] text-[#070709]'
                            : 'border border-white/15 bg-white/5 text-white hover:border-[#2CEAA3]'
                        }`}
                      >
                        {isApplied ? 'Active' : 'Apply'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid={`unlock-pack-${pack.id}`}
                        onClick={() => {
                          const err = onUnlockStylePack(pack.id);
                          if (err) {
                            setTokenMessage(err);
                            return;
                          }
                          setDraftCustom((c) => ({
                            ...c,
                            outfitPrimaryHex: pack.primaryHex,
                            outfitAccentHex: pack.accentHex,
                          }));
                          setTokenMessage(
                            `Unlocked & applied ${pack.name} (-${pack.tokenCost} Tokens)!`
                          );
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded bg-[#F5C542] px-2.5 py-1 text-[11px] font-extrabold text-[#070709] hover:bg-[#ffd45c]"
                      >
                        <Lock className="h-3 w-3" />
                        {pack.tokenCost}T
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
