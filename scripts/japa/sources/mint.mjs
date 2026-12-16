/**
 * Mint free 3D models (CC0). Catalogue + download via permitted mint.gg URLs.
 * https://mint.gg/free-3d-models/
 */

import fs from 'node:fs';
import path from 'node:path';
import { USER_AGENT, PATHS } from '../lib/paths.mjs';

export const MINT_CATALOG_URL = 'https://mint.gg/free-3d-models/catalog.json';
export const MINT_DOWNLOAD_BASE = 'https://mint.gg/free-3d-models/download';

/** Curated industrial / warehouse upgrade set for JAPA. */
export const MINT_INDUSTRIAL = [
  {
    slug: 'low-poly-warehouse',
    name: 'Low Poly Warehouse',
    category: 'architecture',
    japaId: 'japa.architecture.mint_low_poly_warehouse',
    flags: { drivable: false, hasInterior: true, animated: false },
  },
  {
    slug: 'industrial-metal-warehouse',
    name: 'Industrial Metal Warehouse',
    category: 'architecture',
    japaId: 'japa.architecture.mint_industrial_metal_warehouse',
    flags: { drivable: false, hasInterior: true, animated: false },
  },
  {
    slug: 'auto-repair-garage',
    name: 'Auto Repair Garage',
    category: 'architecture',
    japaId: 'japa.architecture.mint_auto_repair_garage',
    flags: { drivable: false, hasInterior: true, animated: false },
  },
  {
    slug: 'modern-factory-building',
    name: 'Modern Factory Building',
    category: 'architecture',
    japaId: 'japa.architecture.mint_modern_factory_building',
    flags: { drivable: false, hasInterior: true, animated: false },
  },
  {
    slug: 'cement-factory',
    name: 'Cement Factory',
    category: 'architecture',
    japaId: 'japa.architecture.mint_cement_factory',
    flags: { drivable: false, hasInterior: true, animated: false },
  },
  {
    slug: 'grain-silo',
    name: 'Grain Silo',
    category: 'architecture',
    japaId: 'japa.architecture.mint_grain_silo',
    flags: { drivable: false, hasInterior: false, animated: false },
  },
  {
    slug: 'aircraft-hangar',
    name: 'Aircraft Hangar',
    category: 'architecture',
    japaId: 'japa.architecture.mint_aircraft_hangar',
    flags: { drivable: false, hasInterior: true, animated: false },
  },
  {
    slug: 'industrial-factory-building',
    name: 'Industrial Factory Building',
    category: 'architecture',
    japaId: 'japa.architecture.mint_industrial_factory_building',
    flags: { drivable: false, hasInterior: true, animated: false },
  },
  {
    slug: 'chemical-plant',
    name: 'Chemical Plant',
    category: 'architecture',
    japaId: 'japa.architecture.mint_chemical_plant',
    flags: { drivable: false, hasInterior: true, animated: false },
  },
  {
    slug: 'abandoned-factory-building',
    name: 'Abandoned Factory Building',
    category: 'architecture',
    japaId: 'japa.architecture.mint_abandoned_factory_building',
    flags: { drivable: false, hasInterior: true, animated: false },
  },
  {
    slug: 'cooling-tower',
    name: 'Industrial Cooling Tower',
    category: 'architecture',
    japaId: 'japa.architecture.mint_cooling_tower',
    flags: { drivable: false, hasInterior: false, animated: false },
  },
  {
    slug: 'factory-smokestack',
    name: 'Factory Smokestack',
    category: 'architecture',
    japaId: 'japa.architecture.mint_factory_smokestack',
    flags: { drivable: false, hasInterior: false, animated: false },
  },
  {
    slug: 'industrial-storage-tank',
    name: 'Industrial Storage Tank',
    category: 'architecture',
    japaId: 'japa.architecture.mint_industrial_storage_tank',
    flags: { drivable: false, hasInterior: false, animated: false },
  },
  {
    slug: 'low-poly-farm-silo',
    name: 'Low-Poly Farm Silo',
    category: 'architecture',
    japaId: 'japa.architecture.mint_low_poly_farm_silo',
    flags: { drivable: false, hasInterior: false, animated: false },
  },
];

export function mintDownloadUrl(slug) {
  return `${MINT_DOWNLOAD_BASE}/${slug}`;
}

export function findMintSpec(id) {
  return (
    MINT_INDUSTRIAL.find((p) => p.japaId === id || p.slug === id) ||
    MINT_INDUSTRIAL.find((p) => p.japaId.endsWith(id) || p.name.toLowerCase().includes(String(id).toLowerCase()))
  );
}

export async function downloadMintGlb(slug, destPath) {
  const url = mintDownloadUrl(slug);
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`Mint download failed ${res.status}: ${url}`);
  const ctype = res.headers.get('content-type') || '';
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 12 || buf.subarray(0, 4).toString('ascii') !== 'glTF') {
    throw new Error(`Mint download did not return GLB (ctype=${ctype}, bytes=${buf.length}): ${url}`);
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buf);
  const finalUrl = res.url || url;
  return { url: finalUrl, requestUrl: url, bytes: buf.length };
}

export function loadLocalMintPicks() {
  const p = path.join(PATHS.staging, 'mint-industrial-picks.json');
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}
