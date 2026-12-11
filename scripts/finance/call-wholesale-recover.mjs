#!/usr/bin/env node
/**
 * Ops helper: POST /api/finance/wholesale/recover with the worker secret.
 *
 * Usage:
 *   TRC_APP_URL=https://example.com \
 *   TRC_FINANCE_WORKER_SECRET=... \
 *   node scripts/finance/call-wholesale-recover.mjs [--max-age-hours 24]
 *
 * Does not talk to payment gateways. Safe to dry-run against a staging host.
 */
const args = process.argv.slice(2);
let maxAgeHours = 24;
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--max-age-hours" && args[i + 1]) {
    maxAgeHours = Number(args[i + 1]);
    i += 1;
  }
}

const base = (process.env.TRC_APP_URL || "").replace(/\/$/, "");
const secret =
  process.env.TRC_FINANCE_WORKER_SECRET || process.env.DISPATCH_SECRET || "";

if (!base) {
  console.error("TRC_APP_URL is required");
  process.exit(1);
}
if (!secret) {
  console.error("TRC_FINANCE_WORKER_SECRET (or DISPATCH_SECRET) is required");
  process.exit(1);
}
if (
  !Number.isInteger(maxAgeHours) ||
  maxAgeHours < 1 ||
  maxAgeHours > 720
) {
  console.error("--max-age-hours must be an integer from 1 to 720");
  process.exit(1);
}

const url = `${base}/api/finance/wholesale/recover`;
const res = await fetch(url, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-trc-worker-secret": secret,
  },
  body: JSON.stringify({ maxAgeHours }),
});
const text = await res.text();
console.log(`HTTP ${res.status}`);
console.log(text);
if (!res.ok) process.exit(1);
