/**
 * Interactive 3D Card Style Gallery (Section 11).
 * Previews all 4 Whot card themes (Classic Nigerian Whot default first,
 * TRC Royal, Lagos Festival, Heritage Textile) using real 3D physical cards.
 */

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Check, FlipHorizontal2, RotateCw } from 'lucide-react';
import {
  CANONICAL_WHOT_DECK,
  CARD_THEMES,
  type CardThemeId,
  type WhotCard,
} from '@/lib/games/whot/cards/catalogue';
import { WhotCard3DFactory } from '@/games/trc-whot-arena/game/cards/cardRenderer3D';
import { detectSoftwareWebGL } from '@/games/trc-whot-arena/game/table/loungeScene3D';

interface CardThemeGallery3DProps {
  selectedTheme: CardThemeId;
  onSaveTheme: (themeId: CardThemeId) => void;
  onClose: () => void;
}

const SAMPLE_CARDS: WhotCard[] = [
  CANONICAL_WHOT_DECK.find((c) => c.id === 'ball_14_01')!,
  CANONICAL_WHOT_DECK.find((c) => c.id === 'angle_2_01')!,
  CANONICAL_WHOT_DECK.find((c) => c.id === 'cross_5_01')!,
  CANONICAL_WHOT_DECK.find((c) => c.id === 'carpet_1_01')!,
  CANONICAL_WHOT_DECK.find((c) => c.id === 'star_8_01')!,
  CANONICAL_WHOT_DECK.find((c) => c.id === 'whot_01')!,
];

export const CardThemeGallery3D: React.FC<CardThemeGallery3DProps> = ({
  selectedTheme,
  onSaveTheme,
  onClose,
}) => {
  const [activeTheme, setActiveTheme] = useState<CardThemeId>(selectedTheme);
  const [viewMode, setViewMode] = useState<'single' | 'hand'>('hand');
  const [sampleIdx, setSampleIdx] = useState(5); // WHOT 20 or Star/Ball
  const [flipped, setFlipped] = useState(false);
  const [rotY, setRotY] = useState(0);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const factoryRef = useRef<WhotCard3DFactory | null>(null);
  const targetRotYRef = useRef(0);

  useEffect(() => {
    targetRotYRef.current = rotY + (flipped ? Math.PI : 0);
  }, [rotY, flipped]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const isSoftwareGl = detectSoftwareWebGL();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0B0D13');

    const camera = new THREE.PerspectiveCamera(40, Math.max(el.clientWidth, 240) / Math.max(el.clientHeight, 240), 0.1, 20);
    camera.position.set(0, 0.2, 2.75);

    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(Math.max(el.clientWidth, 240), Math.max(el.clientHeight, 240));
    el.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight('#B0C4EA', '#1D1410', 1.0));
    const key = new THREE.DirectionalLight('#FFE5BC', 1.65);
    key.position.set(2, 3, 4);
    scene.add(key);

    const factory = new WhotCard3DFactory(renderer.capabilities.getMaxAnisotropy());
    factoryRef.current = factory;
    const displayGroup = new THREE.Group();
    scene.add(displayGroup);
    groupRef.current = displayGroup;

    const resizeObs = new ResizeObserver(() => {
      const w = Math.max(el.clientWidth, 240);
      const h = Math.max(el.clientHeight, 240);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObs.observe(el);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
        else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      displayGroup.rotation.y = THREE.MathUtils.lerp(
        displayGroup.rotation.y,
        targetRotYRef.current,
        1 - Math.exp(-9 * dt)
      );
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
      factory.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => {
    const grp = groupRef.current;
    const factory = factoryRef.current;
    if (!grp || !factory) return;
    grp.clear();

    if (viewMode === 'single') {
      const card = SAMPLE_CARDS[sampleIdx] ?? SAMPLE_CARDS[0];
      const mesh = factory.createCardMesh(card, activeTheme);
      mesh.scale.setScalar(1.55);
      grp.add(mesh);
    } else {
      SAMPLE_CARDS.forEach((card, i) => {
        const mesh = factory.createCardMesh(card, activeTheme);
        const norm = (i / (SAMPLE_CARDS.length - 1)) * 2 - 1;
        mesh.position.set(norm * 0.96, -Math.abs(norm) * 0.14, -Math.abs(norm) * 0.12 + i * 0.015);
        mesh.rotation.z = -norm * 0.22;
        mesh.scale.setScalar(1.08);
        grp.add(mesh);
      });
    }
  }, [activeTheme, viewMode, sampleIdx]);

  const themeSpec = CARD_THEMES.find((t) => t.id === activeTheme) ?? CARD_THEMES[0];

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#070709] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-6 py-3.5">
        <div>
          <h2 className="font-display text-xl font-bold text-white">3D Whot Card Style Gallery</h2>
          <p className="text-xs text-slate-400">
            Classic Nigerian Whot is the default · Visual themes never alter card IDs, legality, or game rules
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              onSaveTheme(activeTheme);
              onClose();
            }}
            className="flex items-center gap-2 rounded-lg bg-[#F5C542] px-4 py-2 text-xs font-bold text-[#070709] whitespace-nowrap"
          >
            <Check className="h-4 w-4" />
            Save {themeSpec.shortLabel} Theme
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
          >
            Back
          </button>
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
        <div className="trc-scroll flex flex-col gap-3 border-b border-white/10 bg-[#0D0F15] p-5 lg:col-span-4 lg:border-b-0 lg:border-r overflow-y-auto">
          {CARD_THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTheme(t.id)}
              className={`rounded-xl border p-4 text-left transition-colors ${
                activeTheme === t.id
                  ? 'border-[#F5C542] bg-[#F5C542]/10'
                  : 'border-white/10 bg-[#131620] hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-base font-bold text-white">{t.name}</span>
                {t.isDefault && <span className="text-xs font-semibold text-[#2CEAA3]">Default</span>}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{t.description}</p>
              <div className="mt-3 flex items-center gap-2">
                {[t.faceBackground, t.faceInkPrimary, t.backPrimary, t.borderAccent].map((hex, i) => (
                  <span
                    key={`${t.id}_${i}`}
                    className="h-4 w-6 rounded border border-white/20"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </button>
          ))}
        </div>

        <div className="flex flex-col bg-[#0B0D13] lg:col-span-8">
          <div ref={mountRef} data-testid="card-gallery-3d-canvas" className="min-h-[320px] flex-1" />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#0D0F15] px-5 py-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setViewMode('hand')}
                className={`rounded px-3 py-1.5 text-xs font-semibold ${
                  viewMode === 'hand' ? 'bg-[#F5C542] text-[#070709]' : 'bg-white/5 text-slate-300'
                }`}
              >
                Full 6-Shape Hand
              </button>
              <button
                type="button"
                onClick={() => setViewMode('single')}
                className={`rounded px-3 py-1.5 text-xs font-semibold ${
                  viewMode === 'single' ? 'bg-[#F5C542] text-[#070709]' : 'bg-white/5 text-slate-300'
                }`}
              >
                Single Card Close-Up
              </button>
              {viewMode === 'single' && (
                <select
                  aria-label="Inspect sample card"
                  value={sampleIdx}
                  onChange={(e) => setSampleIdx(Number(e.target.value))}
                  className="rounded border border-white/15 bg-[#151822] px-2.5 py-1.5 text-xs text-white"
                >
                  {SAMPLE_CARDS.map((c, idx) => (
                    <option key={c.id} value={idx}>
                      {c.shape.toUpperCase()} {c.number}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="flex items-center gap-1.5 rounded border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                {flipped ? 'Show Front' : 'Flip to Back'}
              </button>
              <button
                type="button"
                onClick={() => setRotY((r) => r + Math.PI / 3)}
                className="flex items-center gap-1.5 rounded border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
