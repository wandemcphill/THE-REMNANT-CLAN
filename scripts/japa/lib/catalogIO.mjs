import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PATHS } from './paths.mjs';

export function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

export function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

export function upsertAsset(catalogPath, record) {
  const catalog = readJson(catalogPath);
  const idx = catalog.assets.findIndex((a) => a.id === record.id);
  if (idx >= 0) {
    catalog.assets[idx] = record;
  } else {
    catalog.assets.push(record);
  }
  catalog.updatedAt = new Date().toISOString();
  writeJson(catalogPath, catalog);
  return catalog;
}

export function removeAsset(catalogPath, assetId) {
  const catalog = readJson(catalogPath);
  const before = catalog.assets.length;
  catalog.assets = catalog.assets.filter((a) => a.id !== assetId);
  catalog.updatedAt = new Date().toISOString();
  writeJson(catalogPath, catalog);
  return { removed: before - catalog.assets.length, catalog };
}

export function findAssetAnywhere(assetId) {
  const approved = readJson(PATHS.approvedCatalog);
  const quarantine = readJson(PATHS.quarantineCatalog);
  const inApproved = approved.assets.find((a) => a.id === assetId);
  if (inApproved) return { catalog: 'approved', record: inApproved, file: PATHS.approvedCatalog };
  const inQuarantine = quarantine.assets.find((a) => a.id === assetId);
  if (inQuarantine) {
    return { catalog: 'quarantine', record: inQuarantine, file: PATHS.quarantineCatalog };
  }
  return null;
}

export function emptyLicence(evidencePath, evidenceUrl = null) {
  return {
    name: 'unknown',
    version: null,
    evidencePath,
    evidenceUrl,
    commercialUse: 'unknown',
    modification: 'unknown',
    attributionRequired: 'unknown',
    redistributionStandalone: 'unknown',
    notes: null,
  };
}

export function baseRecord(partial) {
  return {
    id: partial.id,
    name: partial.name,
    category: partial.category,
    publisher: partial.publisher,
    originalCreator: partial.originalCreator,
    sourcePageUrl: partial.sourcePageUrl,
    downloadSourceUrl: partial.downloadSourceUrl ?? null,
    licence: partial.licence,
    dateAcquired: partial.dateAcquired ?? new Date().toISOString(),
    localSourcePath: partial.localSourcePath ?? null,
    localRuntimePath: partial.localRuntimePath ?? null,
    publicRuntimeUrl: partial.publicRuntimeUrl ?? null,
    checksumSha256: partial.checksumSha256 ?? null,
    fileFormat: partial.fileFormat ?? 'glb',
    fileSizeBytes: partial.fileSizeBytes ?? null,
    triangleCount: partial.triangleCount ?? null,
    textures: partial.textures ?? { count: null, maxResolutionPx: null },
    dimensions: partial.dimensions ?? {
      widthM: null,
      heightM: null,
      depthM: null,
      units: 'meters',
    },
    materials: partial.materials ?? [],
    rig: partial.rig ?? {
      hasSkeleton: false,
      hasAnimations: false,
      animationNames: [],
      notes: null,
    },
    lod: partial.lod ?? { available: false, levels: [] },
    collision: partial.collision ?? { available: false, path: null },
    cityTags: partial.cityTags ?? ['global'],
    environmentTags: partial.environmentTags ?? [],
    validationStatus: partial.validationStatus ?? 'pending',
    optimisationStatus: partial.optimisationStatus ?? 'pending',
    approvalStatus: partial.approvalStatus ?? 'awaiting_review',
    concerns: partial.concerns ?? [],
    flags: partial.flags ?? { drivable: false, hasInterior: false, animated: false },
  };
}
