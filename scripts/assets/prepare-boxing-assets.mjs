#!/usr/bin/env node
/**
 * Shared predev/pretest/prebuild entry point. The private FBX source ZIP is
 * optional for clean CI checkouts; the committed generated animated GLB is
 * preserved when the source archive is not present.
 */
import { spawnSync } from "node:child_process";

const node = process.execPath;
const args = process.argv.slice(2);
const run = (script, extra = []) => {
  const result = spawnSync(node, [script, ...extra], { stdio: "inherit", env: process.env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run("scripts/assets/generate-boxing-fighter.mjs", args.includes("--force-model") ? [] : []);
run("scripts/assets/generate-boxing-mixamo-clips.mjs", args.includes("--force-mixamo") ? ["--force"] : []);
