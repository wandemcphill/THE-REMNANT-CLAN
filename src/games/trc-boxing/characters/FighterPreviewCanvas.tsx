"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import type {
  BoxerBodyType,
  BoxerGender,
  BoxerStance,
  FighterAppearance,
  FightingStyle,
} from "@/lib/boxing/types";
import { BoxingClipLibrary } from "../animations/ClipLibraryLoader";
import { resolveFighterClip } from "../animations/AnimationResolver";
import { buildBoxerRig, type LoadedFighterRig } from "./FighterRigBuilder";
import { trcProductionAssetProvider } from "../integration/BoxingAssetProvider";
import { disposeObject3DTree } from "../engine/QualityManager";

interface FighterPreviewCanvasProps {
  gender: BoxerGender;
  heightCm: number;
  bodyType: BoxerBodyType;
  fightingStyle: FightingStyle;
  stance: BoxerStance;
  appearance: FighterAppearance;
}

export function FighterPreviewCanvas({
  gender,
  heightCm,
  bodyType,
  fightingStyle,
  stance,
  appearance,
}: FighterPreviewCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    let disposed = false;
    let rafId = 0;
    let rig: LoadedFighterRig | null = null;

    const width = Math.max(200, el.clientWidth);
    const height = Math.max(220, el.clientHeight);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 20);
    camera.position.set(0.35, 1.25, 2.75);
    camera.lookAt(0, 0.96, 0);

    scene.add(new THREE.HemisphereLight("#e2e8f0", "#1e293b", 1.35));
    const key = new THREE.DirectionalLight("#fff7ed", 1.9);
    key.position.set(1.5, 2.5, 2.2);
    scene.add(key);

    const podium = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.74, 0.08, 24),
      new THREE.MeshStandardMaterial({ color: "#1e293b", metalness: 0.4, roughness: 0.5 }),
    );
    podium.position.y = -0.04;
    scene.add(podium);

    const clips = new BoxingClipLibrary();
    const fighterAsset = trcProductionAssetProvider.getFighterAsset({
      gender,
      appearance,
    });
    Promise.all([
      buildBoxerRig({
        baseModelUrl: fighterAsset.baseModelUrl,
        gender,
        heightCm,
        bodyType,
        appearance,
        castShadow: false,
        loadEntranceRobe: appearance.entranceOutfit === "royal_robe",
      }),
      clips.preloadCore(),
    ])
      .then(([builtRig]) => {
        if (disposed) {
          builtRig.dispose();
          return;
        }
        rig = builtRig;
        scene.add(rig.root);
        const cue = resolveFighterClip(
          { fightingStyle, stance, equippedTechniques: [] },
          "idle",
        );
        const clip = clips.getClip(cue.descriptor.clipName, cue.mirrorForSouthpaw);
        if (clip) {
          const act = rig.mixer.clipAction(clip);
          act.play();
        }

        let prev = performance.now();
        const tick = (now: number) => {
          if (disposed) return;
          rafId = requestAnimationFrame(tick);
          const dt = Math.min(0.05, (now - prev) / 1000);
          prev = now;
          rig?.mixer.update(dt);
          if (rig) rig.root.rotation.y = Math.sin(now * 0.0005) * 0.42;
          renderer.render(scene, camera);
        };
        rafId = requestAnimationFrame(tick);
      })
      .catch(() => {});

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      rig?.dispose();
      disposeObject3DTree(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [gender, heightCm, bodyType, fightingStyle, stance, appearance]);

  return (
    <div
      ref={hostRef}
      className="h-64 w-full overflow-hidden rounded-xl border border-slate-800 bg-gradient-to-b from-slate-900 to-slate-950"
      data-testid="fighter-3d-preview"
    />
  );
}
