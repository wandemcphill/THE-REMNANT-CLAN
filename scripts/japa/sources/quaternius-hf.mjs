/**
 * Quaternius CC0 models redistributed as plain GLB on Hugging Face
 * (codepawl/quaternius-glb). Original creator: Quaternius; licence CC0 1.0.
 * Source page: https://quaternius.com/packs/<pack>.html
 */

import { USER_AGENT } from '../lib/paths.mjs';

const HF_BASE =
  'https://huggingface.co/datasets/codepawl/quaternius-glb/resolve/main/engine';

/** Curated pilot vehicles / buildings with stable pack paths. */
export const QUATERNIUS_PILOT = [
  {
    pack: 'cars',
    packPage: 'https://quaternius.com/packs/cars.html',
    fileKey: 'cars__NormalCar1/cars__NormalCar1.glb',
    name: 'Quaternius Normal Car 1',
    category: 'automobile',
    japaId: 'japa.automobile.quaternius_normal_car_1',
    flags: { drivable: true, hasInterior: false, animated: false },
  },
  {
    pack: 'cars',
    packPage: 'https://quaternius.com/packs/cars.html',
    fileKey: 'cars__SUV/cars__SUV.glb',
    name: 'Quaternius SUV',
    category: 'automobile',
    japaId: 'japa.automobile.quaternius_suv',
    flags: { drivable: true, hasInterior: false, animated: false },
  },
  {
    pack: 'cars',
    packPage: 'https://quaternius.com/packs/cars.html',
    fileKey: 'cars__Taxi/cars__Taxi.glb',
    name: 'Quaternius Taxi',
    category: 'automobile',
    japaId: 'japa.automobile.quaternius_taxi',
    flags: { drivable: true, hasInterior: false, animated: false },
  },
  {
    pack: 'cars',
    packPage: 'https://quaternius.com/packs/cars.html',
    fileKey: 'cars__NormalCar2/cars__NormalCar2.glb',
    name: 'Quaternius Normal Car 2',
    category: 'automobile',
    japaId: 'japa.automobile.quaternius_normal_car_2',
    flags: { drivable: true, hasInterior: false, animated: false },
  },
  {
    pack: 'cars',
    packPage: 'https://quaternius.com/packs/cars.html',
    fileKey: 'cars__SportsCar/cars__SportsCar.glb',
    name: 'Quaternius Sports Car',
    category: 'automobile',
    japaId: 'japa.automobile.quaternius_sports_car',
    flags: { drivable: true, hasInterior: false, animated: false },
  },
];

export function quaterniusDownloadUrl(fileKey) {
  return `${HF_BASE}/${fileKey}`;
}

export async function downloadQuaterniusGlb(fileKey, destPath) {
  const url = quaterniusDownloadUrl(fileKey);
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`Quaternius HF download failed ${res.status}: ${url}`);
  const { default: fs } = await import('node:fs');
  const { default: path } = await import('node:path');
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);
  return { url, bytes: buf.length };
}
