import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { batchStaticMeshesByMaterial } from '../game/world/oshodiTileStreamer';

describe('V9 Streaming-Tile Building Draw-Call Batching', () => {
  it('merges 40 separate building meshes sharing 3 materials into exactly 3 draw calls while keeping excluded meshes', () => {
    const root = new THREE.Group();
    const mats = [
      new THREE.MeshStandardMaterial({ color: 0xd0b090 }),
      new THREE.MeshStandardMaterial({ color: 0xa0b0c0 }),
      new THREE.MeshStandardMaterial({ color: 0x705040 }),
    ];

    for (let i = 0; i < 40; i++) {
      const geo = new THREE.BoxGeometry(8, 6 + (i % 4) * 3, 10);
      const m = new THREE.Mesh(geo, mats[i % 3]);
      m.position.set(i * 12, 3, (i % 5) * 14);
      m.rotation.y = (i % 4) * 0.2;
      m.name = `Bldg_${i}`;
      root.add(m);
    }

    // Add 1 excluded legacy ribbon mesh that must stay separate & toggleable
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), mats[0]);
    ribbon.name = 'RoadSurface_primary';
    ribbon.visible = false;
    root.add(ribbon);

    const res = batchStaticMeshesByMaterial(root, {
      namePrefix: 'TestTile',
      exclude: (o) => o.name.startsWith('RoadSurface_'),
      receiveShadow: true,
    });

    expect(res.originalMeshCount).toBe(40);
    expect(res.batchedMeshCount).toBe(3);
    expect(res.group.children.length).toBe(4); // 3 merged batches + 1 excluded ribbon
    const keptRibbon = res.group.children.find((c) => c.name === 'RoadSurface_primary');
    expect(keptRibbon).toBeTruthy();
    expect(keptRibbon?.visible).toBe(false);

    // Cleanup
    res.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
    });
    mats.forEach((m) => m.dispose());
  });
});
