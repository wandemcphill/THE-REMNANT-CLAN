/**
 * Building definitions distinguish exterior geometry, interiors, entrances,
 * collision, and interaction points from the raw visual mesh.
 */

export interface JapaBuildingGameplayDef {
  id: string;
  displayName: string;
  exteriorAssetId: string;
  interiorAssetId: string | null;
  collisionAssetId: string | null;
  enterable: boolean;
  rooms: Array<{
    id: string;
    label: string;
    usable: boolean;
  }>;
  entrances: Array<{
    id: string;
    offset: { x: number; y: number; z: number };
    facingYawRad: number;
  }>;
  interactionPoints: Array<{
    id: string;
    role: 'door' | 'counter' | 'seat' | 'workstation' | 'storage';
    offset: { x: number; y: number; z: number };
  }>;
}

/**
 * Pilot architecture: modular facade + shutter components as reusable building parts.
 * Lagos enterable buildings use the Surulere compounds. Collision is the footprint box.
 */
export const JAPA_BUILDING_GAMEPLAY_DEFS: readonly JapaBuildingGameplayDef[] = [
  {
    id: 'bld_urban_facade_01',
    displayName: 'Modular Urban Apartments Facade',
    exteriorAssetId: 'japa.architecture.modular_urban_apartments_facade',
    interiorAssetId: null,
    collisionAssetId: null,
    enterable: false,
    rooms: [],
    entrances: [{ id: 'main', offset: { x: 0, y: 0, z: 0 }, facingYawRad: 0 }],
    interactionPoints: [],
  },
  {
    id: 'bld_shutter_door_01',
    displayName: 'Roller Shutter Door Module',
    exteriorAssetId: 'japa.architecture.rollershutter_door',
    interiorAssetId: null,
    collisionAssetId: null,
    enterable: true,
    rooms: [{ id: 'threshold', label: 'Entrance threshold', usable: true }],
    entrances: [{ id: 'shutter', offset: { x: 0, y: 0, z: 0 }, facingYawRad: 0 }],
    interactionPoints: [{ id: 'door', role: 'door', offset: { x: 0, y: 1, z: 0 } }],
  },
  {
    id: 'bld_surulere_face_me',
    displayName: 'Face-Me-I-Face-You Compound',
    exteriorAssetId: 'japa.architecture.surulere_face_me_i_face_you',
    interiorAssetId: null,
    collisionAssetId: null,
    enterable: true,
    rooms: [{ id: 'yard', label: 'Compound yard', usable: true }],
    entrances: [{ id: 'gate', offset: { x: 0, y: 0, z: 0 }, facingYawRad: 0 }],
    interactionPoints: [{ id: 'door', role: 'door', offset: { x: 0, y: 1, z: 1.2 } }],
  },
];
