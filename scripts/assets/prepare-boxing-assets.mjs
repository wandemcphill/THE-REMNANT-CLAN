#!/usr/bin/env node
/**
 * Shared predev/pretest/prebuild entry point. The private FBX source ZIP is
 * optional for clean CI checkouts; once the final animated GLB is committed,
 * clean CI can validate and use it without the proprietary source FBXs.
 */
import { spawnSync } from "node:child_process";

const node = process.execPath;
const args = process.argv.slice(2);
const run = (script, extra = [], env = process.env) => {
  const result = spawnSync(node, [script, ...extra], { stdio: "inherit", env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};

const modelEnv = args.includes("--force-model")
  ? { ...process.env, TRC_REBUILD_BOXING_FIGHTER: "1" }
  : process.env;
run("scripts/assets/generate-boxing-fighter.mjs", [], modelEnv);
run(
  "scripts/assets/generate-boxing-mixamo-clips.mjs",
  args.includes("--force-mixamo") ? ["--force"] : [],
);
