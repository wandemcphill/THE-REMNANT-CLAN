import { USER_AGENT } from '../lib/paths.mjs';

const API = 'https://api.polyhaven.com';

async function phFetch(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Poly Haven API ${res.status} for ${url}`);
  }
  return res.json();
}

export async function listModels(category = null) {
  const url = new URL(`${API}/assets`);
  url.searchParams.set('type', 'models');
  if (category) url.searchParams.set('category', category);
  return phFetch(url.toString());
}

export async function getAssetInfo(slug) {
  const all = await listModels();
  const info = all[slug];
  if (!info) {
    throw new Error(`Poly Haven model not found: ${slug}`);
  }
  return { slug, ...info };
}

export async function getFiles(slug) {
  return phFetch(`${API}/files/${encodeURIComponent(slug)}`);
}

/**
 * Prefer glTF package; pick a mid resolution when available (1k/2k).
 */
export function pickGltfDownload(files) {
  const gltf = files?.gltf;
  if (!gltf || typeof gltf !== 'object') {
    throw new Error('No glTF downloads available for this Poly Haven asset');
  }
  const preferredOrder = ['1k', '2k', '4k', '8k'];
  const keys = Object.keys(gltf);
  const resolution =
    preferredOrder.find((r) => keys.includes(r)) ??
    keys.sort((a, b) => a.localeCompare(b))[0];
  const entry = gltf[resolution]?.gltf;
  if (!entry?.url) {
    throw new Error(`No glTF URL at resolution ${resolution}`);
  }
  return {
    resolution,
    url: entry.url,
    md5: entry.md5 ?? null,
    size: entry.size ?? null,
    // Poly Haven uses singular `include` for companion bin/textures
    includes: entry.include ?? entry.includes ?? {},
  };
}

export function mapPolyHavenCategory(info) {
  const cats = (info.categories || []).map((c) => String(c).toLowerCase());
  if (cats.some((c) => c.includes('furniture') || c.includes('appliance'))) {
    return 'furniture_appliance';
  }
  if (cats.some((c) => c.includes('plant') || c.includes('nature') || c.includes('rock'))) {
    return 'environment';
  }
  if (cats.some((c) => c.includes('vehicle') || c.includes('car') || c.includes('transport'))) {
    return 'automobile';
  }
  if (cats.some((c) => c.includes('building') || c.includes('architecture'))) {
    return 'architecture';
  }
  if (cats.some((c) => c.includes('prop') || c.includes('urban'))) {
    return 'street_object';
  }
  return 'furniture_appliance';
}

export function authorsLabel(info) {
  if (!info.authors || typeof info.authors !== 'object') return 'Poly Haven contributors';
  return Object.keys(info.authors).join(', ') || 'Poly Haven contributors';
}
