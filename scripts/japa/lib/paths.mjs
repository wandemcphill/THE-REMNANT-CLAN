import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../../..');

export const PATHS = {
  repoRoot: REPO_ROOT,
  staging: path.join(REPO_ROOT, 'japa', 'staging'),
  evidence: path.join(REPO_ROOT, 'japa', 'evidence'),
  reports: path.join(REPO_ROOT, 'japa', 'reports'),
  runtime: path.join(REPO_ROOT, 'public', 'japa', 'runtime'),
  collisions: path.join(REPO_ROOT, 'public', 'japa', 'collisions'),
  lod: path.join(REPO_ROOT, 'public', 'japa', 'lod'),
  approvedCatalog: path.join(REPO_ROOT, 'src', 'lib', 'japa', 'catalog', 'approved.catalog.json'),
  quarantineCatalog: path.join(REPO_ROOT, 'src', 'lib', 'japa', 'catalog', 'quarantine.catalog.json'),
};

export const USER_AGENT = 'TRC-JAPA/1.0 (The Remnant Clan; asset-pipeline)';
