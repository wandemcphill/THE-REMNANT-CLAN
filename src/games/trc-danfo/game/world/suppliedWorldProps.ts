/**
 * Places supplied GLB and Surulere FBX props beside the driveable Lagos graph.
 * Models sit off the carriageway so fuel aprons and mechanic bays stay drivable.
 */

import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { publicModelUrl } from '../assets/publicAssetUrl';

interface PropPlacement {
  url: string;
  format: 'glb' | 'fbx';
  x: number;
  z: number;
  yaw: number;
  targetSizeM: number;
}

const SUPPLIED_WORLD_PROPS: readonly PropPlacement[] = [
  { url: publicModelUrl('world/fuel/modern-gas-station'), format: 'glb', x: -46, z: -165, yaw: Math.PI / 2, targetSizeM: 22 },
  { url: publicModelUrl('world/fuel/modern-fuel-pump'), format: 'glb', x: 46, z: -62, yaw: -Math.PI / 2, targetSizeM: 8 },
  { url: publicModelUrl('world/fuel/highway-truck-stop'), format: 'glb', x: 138, z: -24, yaw: 0, targetSizeM: 28 },
  { url: publicModelUrl('world/fuel/petrol-pump-station'), format: 'glb', x: -46, z: 36, yaw: Math.PI / 2, targetSizeM: 16 },
  { url: publicModelUrl('world/fuel/ev-charging-station'), format: 'glb', x: -148, z: 115, yaw: Math.PI, targetSizeM: 14 },
  { url: publicModelUrl('world/fuel/abandoned-gas-station'), format: 'glb', x: -96, z: 205, yaw: Math.PI / 2, targetSizeM: 24 },
  { url: publicModelUrl('world/fuel/modern-gas-station'), format: 'glb', x: 188, z: 412, yaw: -Math.PI / 2, targetSizeM: 22 },
  { url: publicModelUrl('world/workshops/two-bay-repair-garage'), format: 'glb', x: 48, z: -142, yaw: -Math.PI / 2, targetSizeM: 18 },
  // Mint CC0 warehouses / factories / plants (upgrade pack)
  { url: publicModelUrl('world/industrial/auto-repair-garage'), format: 'glb', x: 72, z: -148, yaw: Math.PI / 2, targetSizeM: 16 },
  { url: publicModelUrl('world/industrial/car-mechanic-workshop'), format: 'glb', x: -58, z: -70, yaw: 0, targetSizeM: 18 },
  { url: publicModelUrl('world/industrial/metal-prefab-garage'), format: 'glb', x: 58, z: 20, yaw: -Math.PI / 2, targetSizeM: 14 },
  { url: publicModelUrl('world/industrial/industrial-metal-warehouse'), format: 'glb', x: 155, z: -90, yaw: 0.2, targetSizeM: 36 },
  { url: publicModelUrl('world/industrial/abandoned-warehouse-building'), format: 'glb', x: -165, z: 40, yaw: -0.3, targetSizeM: 32 },
  { url: publicModelUrl('world/industrial/modern-factory-building'), format: 'glb', x: 200, z: 120, yaw: Math.PI / 2, targetSizeM: 40 },
  { url: publicModelUrl('world/industrial/cement-factory'), format: 'glb', x: -190, z: 220, yaw: 0.5, targetSizeM: 44 },
  { url: publicModelUrl('world/industrial/container-port-terminal'), format: 'glb', x: 230, z: 380, yaw: -0.6, targetSizeM: 48 },
  { url: publicModelUrl('world/industrial/electrical-substation'), format: 'glb', x: -120, z: -250, yaw: 0.1, targetSizeM: 22 },
  { url: publicModelUrl('world/industrial/metal-water-tower'), format: 'glb', x: 95, z: 250, yaw: 0, targetSizeM: 18 },
  { url: publicModelUrl('world/street/stop-sign'), format: 'glb', x: 11, z: -128, yaw: 0, targetSizeM: 2.4 },
  { url: publicModelUrl('world/sports/small-football-stadium'), format: 'glb', x: 210, z: -240, yaw: 0.4, targetSizeM: 70 },
  { url: publicModelUrl('world/sports/soccer-stadium'), format: 'glb', x: -175, z: -30, yaw: 0.3, targetSizeM: 48 },
  { url: publicModelUrl('world/sports/sports-complex-diorama'), format: 'glb', x: 176, z: 48, yaw: -0.4, targetSizeM: 36 },
  { url: publicModelUrl('world/sports/skateboard-half-pipe'), format: 'glb', x: -158, z: 150, yaw: 0.6, targetSizeM: 14 },
  { url: publicModelUrl('world/surulere/01_Houses/Bungalow_3Bed/Compound_LivedIn/NG_Bungalow_3Bed_Compound_LivedIn', 'fbx'), format: 'fbx', x: -62, z: -210, yaw: 0.2, targetSizeM: 16 },
  { url: publicModelUrl('world/surulere/01_Houses/FaceMeIFaceYou/Compound_LivedIn/NG_FaceMeIFaceYou_Compound_LivedIn', 'fbx'), format: 'fbx', x: 62, z: -210, yaw: -0.3, targetSizeM: 18 },
  { url: publicModelUrl('world/surulere/01_Houses/Duplex/Compound_LivedIn/NG_Duplex_Compound_LivedIn', 'fbx'), format: 'fbx', x: -64, z: 78, yaw: 0.15, targetSizeM: 16 },
  { url: publicModelUrl('world/surulere/01_Houses/BlockOfFlats_3Storey/Compound_LivedIn/NG_BlockOfFlats_3Storey_Compound_LivedIn', 'fbx'), format: 'fbx', x: 66, z: 78, yaw: -0.2, targetSizeM: 22 },
  { url: publicModelUrl('world/surulere/03_Furniture_Props/NG_Prop_generator', 'fbx'), format: 'fbx', x: -48, z: -198, yaw: 0.4, targetSizeM: 1.6 },
  { url: publicModelUrl('world/surulere/03_Furniture_Props/NG_Prop_water_tank', 'fbx'), format: 'fbx', x: 50, z: -198, yaw: 0.2, targetSizeM: 2.2 },
  { url: publicModelUrl('world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Div_tyre', 'fbx'), format: 'fbx', x: 16, z: -120, yaw: 0, targetSizeM: 5 },
  { url: publicModelUrl('world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Tree_Palm', 'fbx'), format: 'fbx', x: 12, z: -150, yaw: 0, targetSizeM: 7 },
  { url: publicModelUrl('world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Shrub', 'fbx'), format: 'fbx', x: -12, z: -110, yaw: 0.4, targetSizeM: 1.6 },
  { url: publicModelUrl('world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Street_Sign', 'fbx'), format: 'fbx', x: 12, z: -80, yaw: Math.PI, targetSizeM: 2.8 },
  { url: publicModelUrl('world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Road_OpenDrain', 'fbx'), format: 'fbx', x: -11, z: -40, yaw: 0, targetSizeM: 6 },
  { url: publicModelUrl('world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Zebra_Worn_7m', 'fbx'), format: 'fbx', x: 0, z: -96, yaw: 0, targetSizeM: 7 },
  // Mint CC0 static Lagos crowd fillers (unrigged; Mixamo remains the animated pipeline)
  { url: publicModelUrl('characters/static/nigerian-man-in-agbada'), format: 'glb', x: -14, z: -198, yaw: 0.4, targetSizeM: 1.78 },
  { url: publicModelUrl('characters/static/nigerian-woman-in-ankara-dress'), format: 'glb', x: 14, z: -198, yaw: -0.5, targetSizeM: 1.72 },
  { url: publicModelUrl('characters/static/realistic-young-black-man'), format: 'glb', x: -18, z: -182, yaw: 2.6, targetSizeM: 1.76 },
  { url: publicModelUrl('characters/static/ghanaian-man-in-kente-cloth'), format: 'glb', x: 16, z: -182, yaw: -2.2, targetSizeM: 1.78 },
  { url: publicModelUrl('characters/static/nigerian-man-in-agbada'), format: 'glb', x: -118, z: 88, yaw: 1.1, targetSizeM: 1.78 },
  { url: publicModelUrl('characters/static/nigerian-woman-in-ankara-dress'), format: 'glb', x: -92, z: 102, yaw: -0.8, targetSizeM: 1.72 },
  { url: publicModelUrl('characters/static/realistic-young-black-man'), format: 'glb', x: -58, z: 182, yaw: 0.3, targetSizeM: 1.76 },
  { url: publicModelUrl('characters/static/ghanaian-man-in-kente-cloth'), format: 'glb', x: -32, z: 198, yaw: -1.4, targetSizeM: 1.78 },
  { url: publicModelUrl('characters/static/nigerian-woman-in-ankara-dress'), format: 'glb', x: -58, z: 360, yaw: 2.1, targetSizeM: 1.72 },
  { url: publicModelUrl('characters/static/realistic-young-black-man'), format: 'glb', x: -32, z: 376, yaw: -0.4, targetSizeM: 1.76 },
];

function fitToGround(object: THREE.Object3D, targetSizeM: number): void {
  object.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(object);
  const size = bounds.getSize(new THREE.Vector3());
  const longest = Math.max(size.x, size.y, size.z, 0.01);
  object.scale.multiplyScalar(targetSizeM / longest);
  object.updateMatrixWorld(true);
  const grounded = new THREE.Box3().setFromObject(object);
  object.position.y -= grounded.min.y;
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });
}

export function mountSuppliedWorldProps(scene: THREE.Scene): { dispose: () => void } {
  const roots: THREE.Object3D[] = [];
  let disposed = false;
  const gltfLoader = new GLTFLoader();
  const fbxManager = new THREE.LoadingManager();
  fbxManager.setURLModifier((url) => {
    if (!url.includes('/surulere/01_Houses/') || !url.endsWith('.png') || url.includes('.fbm/')) return url;
    const match = url.match(/\/([^/]+)\/([^/]+)\/([^/]+\.png)$/);
    if (!match) return url;
    const folder = `NG_${match[1]}_${match[2]}.fbm`;
    return url.replace(`/${match[2]}/${match[3]}`, `/${match[2]}/${folder}/${match[3]}`);
  });
  const fbxLoader = new FBXLoader(fbxManager);

  for (const placement of SUPPLIED_WORLD_PROPS) {
    const root = new THREE.Group();
    root.position.set(placement.x, 0, placement.z);
    root.rotation.y = placement.yaw;
    root.name = `supplied:${placement.url}`;
    scene.add(root);
    roots.push(root);

    const onLoaded = (object: THREE.Object3D) => {
      if (disposed) return;
      fitToGround(object, placement.targetSizeM);
      root.add(object);
    };

    if (placement.format === 'glb') {
      gltfLoader.load(placement.url, (gltf) => onLoaded(gltf.scene), undefined, () => undefined);
    } else {
      fbxLoader.load(placement.url, onLoaded, undefined, () => undefined);
    }
  }

  return {
    dispose() {
      disposed = true;
      for (const root of roots) {
        scene.remove(root);
      }
    },
  };
}
