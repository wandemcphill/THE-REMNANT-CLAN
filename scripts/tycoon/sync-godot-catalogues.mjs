#!/usr/bin/env node
/**
 * Keeps the Godot client's display catalogues identical to the server engine catalogues.
 * The server copy (src/lib/games/property-tycoon/data) is the source of truth.
 *
 *   node scripts/tycoon/sync-godot-catalogues.mjs          # copy server -> Godot
 *   node scripts/tycoon/sync-godot-catalogues.mjs --check  # exit 1 when they differ (used by CI/tests)
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const serverDir = join(root, "src", "lib", "games", "property-tycoon", "data");
const godotDir = join(root, "clients", "lagos-property-tycoon", "data");

export const CATALOGUE_MAP = {
  "agbero_event_config.json": "events",
  "board_config.json": "board",
  "checkpoint_config.json": "traffic",
  "demo_seed.json": "demo",
  "district_catalogue.json": "board",
  "event_catalogue.json": "events",
  "prison_config.json": "prisons",
  "prison_transport_config.json": "prisons",
  "property_catalogue.json": "properties",
  "property_development.json": "properties",
  "room_rules.json": "tournaments",
  "sample_players.json": "demo",
  "seasonal_event_schedule.json": "events",
  "tournament_config.json": "tournaments",
  "traffic_event_config.json": "traffic",
  "utility_catalogue.json": "properties",
};

const normalise = (text) => JSON.stringify(JSON.parse(text));
const check = process.argv.includes("--check");
let drift = 0;

for (const [file, sub] of Object.entries(CATALOGUE_MAP)) {
  const from = join(serverDir, file);
  const to = join(godotDir, sub, file);
  if (!existsSync(from)) {
    console.error(`missing server catalogue: ${file}`);
    drift += 1;
    continue;
  }
  const same = existsSync(to) && normalise(readFileSync(from, "utf8")) === normalise(readFileSync(to, "utf8"));
  if (same) continue;
  if (check) {
    console.error(`DRIFT: ${file} differs from clients/lagos-property-tycoon/data/${sub}/${file}`);
    drift += 1;
  } else {
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    console.log(`synced ${file} -> data/${sub}/`);
  }
}

if (check && drift > 0) process.exit(1);
if (check) console.log(`catalogues in sync (${Object.keys(CATALOGUE_MAP).length} files)`);
