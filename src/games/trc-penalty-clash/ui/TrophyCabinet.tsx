/**
 * TRC ARENA — PENALTY CLASH
 * Permanent 3D Championship Trophy Cabinet
 * Renders a live interactive 3D rotating gold championship cup via Three.js (`createChampionshipTrophyMesh`)
 * alongside won tournament trophies with full competition metadata, or an empty state CTA.
 */

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Award, Calendar, Trophy, Users } from 'lucide-react';
import type { TrophyRecord } from '../types';
import { createChampionshipTrophyMesh } from '../tournaments/TrophyCeremony';

interface TrophyCabinetProps {
  trophies: TrophyRecord[];
  onGoToTournaments: () => void;
}

const Trophy3DStage: React.FC<{ variant: TrophyRecord['styleVariant'] }> = ({ variant }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const width = el.clientWidth || 320;
    const height = el.clientHeight || 240;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090B10');

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 20);
    camera.position.set(0, 0.48, 1.55);
    camera.lookAt(0, 0.34, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    const key = new THREE.DirectionalLight('#FFF3D4', 2.8);
    key.position.set(2.5, 4, 3);
    const rim = new THREE.DirectionalLight('#2CEAA3', 1.4);
    rim.position.set(-2.5, 2.5, -2);
    const amb = new THREE.HemisphereLight('#DCE8FF', '#12151E', 1.2);
    scene.add(key, rim, amb);

    // Sleek display plinth
    const plinthGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.08, 28);
    const plinthMat = new THREE.MeshStandardMaterial({ color: '#141822', roughness: 0.35, metalness: 0.4 });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.04;
    scene.add(plinth);

    const { group: trophy, disposables } = createChampionshipTrophyMesh(variant);
    scene.add(trophy);

    let rafId = 0;
    let dragging = false;
    let lastX = 0;
    let rotY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      rotY += (e.clientX - lastX) * 0.012;
      lastX = e.clientX;
    };
    const onPointerUp = () => {
      dragging = false;
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    let lastTime = performance.now();
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (!dragging) rotY += dt * 0.65;
      trophy.rotation.y = rotY;
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      plinthGeo.dispose();
      plinthMat.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
    };
  }, [variant]);

  return (
    <div
      ref={hostRef}
      style={{
        width: '100%',
        height: 230,
        borderRadius: 4,
        overflow: 'hidden',
        border: '1px solid rgba(245, 197, 66, 0.28)',
        cursor: 'grab',
      }}
      title="Drag horizontally to inspect 3D Championship Trophy"
      data-testid="trophy-3d-stage"
    />
  );
};

export const TrophyCabinet: React.FC<TrophyCabinetProps> = ({ trophies, onGoToTournaments }) => {
  const [selectedId, setSelectedId] = useState<string | null>(trophies[0]?.trophyId ?? null);
  const active = trophies.find((t) => t.trophyId === selectedId) ?? trophies[0] ?? null;

  return (
    <div className="pcg-hub-panel pcg-interactive" data-testid="trophy-cabinet-panel">
      <div className="pcg-panel-header">
        <div>
          <h2 className="pcg-font-display pcg-panel-title">3D CHAMPIONSHIP TROPHY CABINET</h2>
          <div className="pcg-panel-subtitle">
            Permanent TRC silverware earned in official penalty shootout tournaments · {trophies.length} Won
          </div>
        </div>
      </div>

      {trophies.length === 0 ? (
        <div className="pcg-empty-state" data-testid="trophy-cabinet-empty">
          <Trophy size={34} style={{ color: '#F5C542', opacity: 0.72 }} />
          <div className="pcg-font-display" style={{ fontSize: 16, fontWeight: 700, marginTop: 10 }}>
            YOUR TROPHY CABINET IS READY FOR SILVERWARE
          </div>
          <p style={{ fontSize: 12, color: '#9BA3B4', maxWidth: 380, margin: '6px auto 14px', lineHeight: 1.5 }}>
            Win a Single Elimination or Round Robin TRC Tournament to trigger the live stadium 3D Trophy
            Lift Ceremony and permanently engrave your Championship Cup here.
          </p>
          <button type="button" className="pcg-btn pcg-btn-gold" onClick={onGoToTournaments}>
            <Trophy size={13} /> ENTER TOURNAMENTS
          </button>
        </div>
      ) : (
        <div className="pcg-cabinet-grid">
          <div>
            {active && <Trophy3DStage variant={active.styleVariant} />}
            {active && (
              <div className="pcg-trophy-plaque">
                <div className="pcg-font-display" style={{ fontSize: 16, fontWeight: 700, color: '#F5C542' }}>
                  {active.tournamentName}
                </div>
                <div className="pcg-font-mono" style={{ fontSize: 11, color: '#C5CCDA', marginTop: 4 }}>
                  {active.edition} · Final {active.finalScore} vs {active.runnerUpName}
                </div>
                <div className="pcg-trophy-meta-row pcg-font-mono">
                  <span>
                    <Award size={12} /> Champion: {active.championName}
                  </span>
                  <span>
                    <Users size={12} /> {active.participantsCount} Teams
                  </span>
                  <span>
                    <Calendar size={12} /> {new Date(active.wonAtIso).toLocaleDateString()}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="pcg-trophy-list">
            {trophies.map((t) => (
              <button
                key={t.trophyId}
                type="button"
                className={`pcg-list-card ${active?.trophyId === t.trophyId ? 'is-active' : ''}`}
                onClick={() => setSelectedId(t.trophyId)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Trophy size={16} style={{ color: '#F5C542' }} />
                  <div style={{ textAlign: 'left' }}>
                    <div className="pcg-font-display" style={{ fontSize: 13, fontWeight: 700 }}>
                      {t.tournamentName}
                    </div>
                    <div className="pcg-font-mono" style={{ fontSize: 10, color: '#9BA3B4' }}>
                      {t.edition} · {t.finalScore} · {new Date(t.wonAtIso).toLocaleDateString()}
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
