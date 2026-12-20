import * as THREE from 'three';
import type { CharacterAppearance } from '../types';

export type FallbackFootballerRole = 'shooter' | 'goalkeeper';

function material(color: string, roughness = 0.82): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02 });
}

function addLimb(
  parent: THREE.Group,
  name: string,
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius: number,
  mat: THREE.Material,
): THREE.Mesh {
  const delta = new THREE.Vector3().subVectors(to, from);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.88, radius, delta.length(), 10),
    mat,
  );
  mesh.name = name;
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addSphere(
  parent: THREE.Group,
  name: string,
  position: THREE.Vector3,
  scale: THREE.Vector3,
  mat: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mat);
  mesh.name = name;
  mesh.position.copy(position);
  mesh.scale.copy(scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Always-visible fallback for the Penalty Clash player roles.
 * It is deliberately a recognisable human footballer, not a ball-only or
 * abstract marker fallback; it is replaced by the full Mixamo rig on success.
 */
export function createFallbackFootballer(
  role: FallbackFootballerRole,
  appearance: CharacterAppearance,
): THREE.Group {
  const group = new THREE.Group();
  group.name = role === 'shooter' ? 'ShooterProceduralFallback' : 'GoalkeeperProceduralFallback';
  group.scale.setScalar(Math.max(0.84, Math.min(1.14, (appearance.heightCm || 180) / 180)));

  const skin = material(appearance.skinToneHex || '#70452F');
  const hair = material(appearance.hairHex || '#17120F');
  const shirt = material(appearance.shirtHex || (role === 'shooter' ? '#1C2845' : '#087F5B'));
  const shorts = material(appearance.shortsHex || '#141822');
  const socks = material(appearance.socksHex || (role === 'shooter' ? '#F5C542' : '#087F5B'));
  const boots = material(appearance.bootsHex || '#171A22', 0.62);
  const gloves = material(appearance.gloveHex || '#F3F6FA', 0.68);
  const shoeAccent = material('#D4AF37', 0.58);

  // Torso, neck, head and hair cap.
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.265, 0.58, 16), shirt);
  torso.name = 'FallbackTorso';
  torso.position.set(0, 1.24, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  group.add(torso);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.12, 12), skin);
  neck.name = 'FallbackNeck';
  neck.position.set(0, 1.59, 0);
  group.add(neck);

  addSphere(group, 'FallbackHead', new THREE.Vector3(0, 1.73, 0), new THREE.Vector3(0.125, 0.155, 0.12), skin);
  addSphere(group, 'FallbackHair', new THREE.Vector3(0, 1.83, -0.005), new THREE.Vector3(0.13, 0.075, 0.125), hair);

  const shortsMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.205, 0.24, 16), shorts);
  shortsMesh.name = 'FallbackShorts';
  shortsMesh.position.set(0, 0.84, 0);
  shortsMesh.castShadow = true;
  group.add(shortsMesh);

  // Arms: a slight natural outward stance makes both hands readable at broadcast distance.
  for (const side of [-1, 1] as const) {
    const shoulder = new THREE.Vector3(side * 0.235, 1.43, 0);
    const elbow = new THREE.Vector3(side * 0.33, 1.12, 0.015);
    const wrist = new THREE.Vector3(side * 0.31, 0.93, 0.04);
    addSphere(group, `FallbackShoulder${side}`, shoulder, new THREE.Vector3(0.095, 0.105, 0.1), shirt);
    addLimb(group, `FallbackUpperArm${side}`, shoulder, elbow, 0.068, shirt);
    addLimb(group, `FallbackForearm${side}`, elbow, wrist, 0.052, role === 'goalkeeper' ? shirt : skin);
    addSphere(
      group,
      `FallbackHand${side}`,
      wrist,
      new THREE.Vector3(0.052, 0.06, 0.045),
      role === 'goalkeeper' ? gloves : skin,
    );
  }

  // Legs, socks and boots.
  for (const side of [-1, 1] as const) {
    const hip = new THREE.Vector3(side * 0.115, 0.77, 0);
    const knee = new THREE.Vector3(side * 0.13, 0.43, 0.015);
    const ankle = new THREE.Vector3(side * 0.13, 0.13, 0.015);
    addLimb(group, `FallbackThigh${side}`, hip, knee, 0.09, shorts);
    addSphere(group, `FallbackKnee${side}`, knee, new THREE.Vector3(0.075, 0.08, 0.075), skin);
    addLimb(group, `FallbackShin${side}`, knee, ankle, 0.055, socks);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.085, 0.25), boots);
    boot.name = `FallbackBoot${side}`;
    boot.position.set(side * 0.13, 0.055, 0.08);
    boot.castShadow = true;
    group.add(boot);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.132, 0.018, 0.252), shoeAccent);
    sole.name = `FallbackBootSole${side}`;
    sole.position.set(side * 0.13, 0.012, 0.08);
    group.add(sole);
  }

  if (role === 'goalkeeper') {
    // Glove cuffs identify the keeper even when the full animation rig cannot load.
    for (const side of [-1, 1] as const) {
      addSphere(
        group,
        `FallbackGlove${side}`,
        new THREE.Vector3(side * 0.31, 0.92, 0.04),
        new THREE.Vector3(0.075, 0.075, 0.055),
        gloves,
      );
    }
  }

  return group;
}

export function disposeFallbackFootballer(group: THREE.Group): void {
  group.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of materials) mat.dispose();
  });
}
