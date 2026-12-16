import * as THREE from 'three';

/**
 * Composite 3D in-world objective waypoint beacon (5 distinct sub-meshes)
 * anchored flush on the ground at (x, 0, z) for the active TRC storyline dispatch.
 */
export class QuestWaypointBeacon {
  public readonly root = new THREE.Group();
  private readonly outerRing: THREE.Mesh;
  private readonly innerDisc: THREE.Mesh;
  private readonly guideColumn: THREE.Mesh;
  private readonly diamondGroup = new THREE.Group();
  private readonly diamondMesh: THREE.Mesh;
  private readonly diamondCollar: THREE.Mesh;
  private elapsed = 0;

  constructor() {
    this.root.name = 'trc_quest_waypoint_beacon';
    this.root.visible = false;

    // 1. Brushed bronze ground ring (flush at y = 0.04 to prevent Z-fighting)
    const outerRingGeo = new THREE.RingGeometry(0.95, 1.25, 32);
    outerRingGeo.rotateX(-Math.PI / 2);
    const outerRingMat = new THREE.MeshStandardMaterial({
      color: 0xd99b43,
      emissive: 0x7c4f12,
      emissiveIntensity: 0.65,
      roughness: 0.32,
      metalness: 0.65,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    this.outerRing.position.y = 0.04;
    this.root.add(this.outerRing);

    // 2. Soft translucent amber ground halo
    const innerDiscGeo = new THREE.CircleGeometry(0.94, 28);
    innerDiscGeo.rotateX(-Math.PI / 2);
    const innerDiscMat = new THREE.MeshBasicMaterial({
      color: 0xf2b857,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.innerDisc = new THREE.Mesh(innerDiscGeo, innerDiscMat);
    this.innerDisc.position.y = 0.03;
    this.root.add(this.innerDisc);

    // 3. Slender translucent vertical guide shaft (helps spot objective down the boulevard)
    const colGeo = new THREE.CylinderGeometry(0.06, 0.24, 5.2, 14, 1, true);
    const colMat = new THREE.MeshBasicMaterial({
      color: 0xf2b857,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.guideColumn = new THREE.Mesh(colGeo, colMat);
    this.guideColumn.position.y = 2.65;
    this.root.add(this.guideColumn);

    // 4. Floating faceted amber octahedron diamond
    const diamondGeo = new THREE.OctahedronGeometry(0.42, 0);
    const diamondMat = new THREE.MeshStandardMaterial({
      color: 0xf7c565,
      emissive: 0xc27b1a,
      emissiveIntensity: 0.72,
      roughness: 0.22,
      metalness: 0.45,
    });
    this.diamondMesh = new THREE.Mesh(diamondGeo, diamondMat);
    this.diamondMesh.scale.set(0.85, 1.35, 0.85);
    this.diamondGroup.add(this.diamondMesh);

    // 5. Dark obsidian equatorial collar around the diamond for crisp silhouette contrast
    const collarGeo = new THREE.TorusGeometry(0.44, 0.045, 8, 20);
    collarGeo.rotateX(Math.PI / 2);
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0x161c26,
      roughness: 0.55,
      metalness: 0.25,
    });
    this.diamondCollar = new THREE.Mesh(collarGeo, collarMat);
    this.diamondGroup.add(this.diamondCollar);

    this.diamondGroup.position.y = 2.95;
    this.root.add(this.diamondGroup);
  }

  public setTarget(x: number, z: number, visible: boolean): void {
    this.root.visible = visible;
    if (visible) {
      this.root.position.set(x, 0, z);
    }
  }

  public update(dt: number): void {
    if (!this.root.visible) return;
    this.elapsed += Math.min(Math.max(dt, 0), 0.1);
    this.diamondGroup.rotation.y = this.elapsed * 1.45;
    this.diamondGroup.position.y = 2.95 + Math.sin(this.elapsed * 2.4) * 0.22;
    const pulse = 1 + Math.sin(this.elapsed * 2.8) * 0.08;
    this.outerRing.scale.set(pulse, 1, pulse);
  }

  public dispose(): void {
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  }
}
