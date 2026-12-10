/**
 * Launch Next against the disposable local Supabase stack.
 *
 * Why: `.env.local` often points at the live project. Process env must be set
 * before `next dev` so both SSR and client bundles target 127.0.0.1:54321.
 *
 * Prerequisites: local API on :54321 (e.g. trc-local-sb), free port :3200.
 *
 * Usage: npm run dev:local
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const PORT = process.env.PORT || "3200";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const env = {
  ...process.env,
  PORT,
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  // Standard local Supabase demo anon / service role JWTs (not live secrets).
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0",
  SUPABASE_SERVICE_ROLE_KEY:
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU",
};

// Invoke Next through node + the package entrypoint so Windows does not need
 // `shell: true` for `.cmd` shims (avoids DEP0190 / spawn EINVAL).
const nextCli = path.join(root, "node_modules", "next", "dist", "bin", "next");

const child = spawn(process.execPath, [nextCli, "dev", "-p", PORT], {
  env,
  stdio: "inherit",
  cwd: root,
  windowsHide: true,
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
