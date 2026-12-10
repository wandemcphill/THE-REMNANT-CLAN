// trc-media Storage API E2E (PRD §3 fallback bucket, migrations 20261266 + 20261272).
//
// Setup (local disposable stack): create a fresh database, start storage-api v1.33.0 on
// that database (it runs its own migrations on boot), then set the storage role's
// search_path (`alter role supabase_storage_admin in database <db> set search_path = storage, public`)
// and `grant usage on schema storage to anon, authenticated, service_role`, restart storage-api,
// and apply migrations 20261266 and 20261272 to that database before running this script.
//
// Verifies the live-equivalent policy model:
//   - service_role may upload (server-only writes via /api/upload)
//   - MIME allowlist is enforced
//   - authenticated and anon clients cannot write, overwrite, or delete trc-media objects
//   - public read works and returns the uploaded bytes unchanged
//
// Required env:
//   TRC_STORAGE_URL   e.g. http://127.0.0.1:54399 (storage-api base URL, no trailing slash)
//   TRC_JWT_SECRET    HS256 secret the storage instance verifies JWTs with (AUTH_JWT_SECRET)
//   TRC_ANON_KEY      anon JWT
//   TRC_SERVICE_KEY   service_role JWT
// Exit code 0 = all checks passed; 1 = at least one check failed.

import crypto from "node:crypto";

const base = (process.env.TRC_STORAGE_URL || "").replace(/\/$/, "");
const secret = process.env.TRC_JWT_SECRET || "";
const anon = process.env.TRC_ANON_KEY || "";
const svc = process.env.TRC_SERVICE_KEY || "";

if (!base || !secret || !anon || !svc) {
  console.error("Missing TRC_STORAGE_URL, TRC_JWT_SECRET, TRC_ANON_KEY or TRC_SERVICE_KEY");
  process.exit(1);
}

const b64u = (value) => Buffer.from(value).toString("base64url");
const signHs256 = (payload) => {
  const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64u(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
};

const uid = crypto.randomUUID();
const userJwt = signHs256({ sub: uid, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 });
const path = `${uid}/e2e-probe.png`;
const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

let failures = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${detail ? ` (${detail})` : ""}`);
  if (!ok) failures += 1;
};

// Storage API returns HTTP 400 with the real error code in the JSON `statusCode` field
// for denials (e.g. 415 invalid MIME, 403 RLS). Compare on that code.
const errorCode = (res) => {
  try {
    const parsed = JSON.parse(res.text);
    return String(parsed.statusCode ?? res.status);
  } catch {
    return String(res.status);
  }
};

const call = async (method, url, token, body, headers = {}) => {
  const res = await fetch(base + url, {
    method,
    headers: { apikey: token, Authorization: `Bearer ${token}`, ...headers },
    body,
  });
  const text = await res.text();
  return { status: res.status, text };
};

try {
  const bucket = await call("GET", "/bucket/trc-media", svc);
  check("bucket trc-media exists and is public", bucket.status === 200 && /"public":true/.test(bucket.text), `status ${bucket.status}`);

  const up = await call("POST", `/object/trc-media/${path}`, svc, png, { "content-type": "image/png" });
  check("service_role upload png succeeds", up.status === 200, `status ${up.status}`);

  const badMime = await call("POST", `/object/trc-media/${uid}/bad.txt`, svc, Buffer.from("hi"), { "content-type": "text/plain" });
  check("MIME allowlist rejects text/plain", errorCode(badMime) === "415", `code ${errorCode(badMime)}`);

  const authUp = await call("POST", `/object/trc-media/${uid}/user-probe.png`, userJwt, png, { "content-type": "image/png" });
  check("authenticated own-folder upload denied by RLS", errorCode(authUp) === "403", `code ${errorCode(authUp)}`);

  const anonUp = await call("POST", `/object/trc-media/anon-probe-${uid}.png`, anon, png, { "content-type": "image/png" });
  check("anon upload denied by RLS", errorCode(anonUp) === "403", `code ${errorCode(anonUp)}`);

  const authPut = await call("PUT", `/object/trc-media/${path}`, userJwt, Buffer.from("tampered"), { "content-type": "image/png" });
  check("authenticated overwrite denied by RLS", errorCode(authPut) === "403", `code ${errorCode(authPut)}`);

  await call("DELETE", `/object/trc-media/${path}`, userJwt);
  const pub = await fetch(`${base}/object/public/trc-media/${path}`);
  const pubBytes = Buffer.from(await pub.arrayBuffer());
  check("authenticated delete did not remove object; anon public read returns original bytes", pub.status === 200 && pubBytes.equals(png), `status ${pub.status}, bytes ${pubBytes.length}`);

  const cleanup = await call("DELETE", `/object/trc-media/${path}`, svc);
  check("service_role cleanup delete succeeds", cleanup.status === 200, `status ${cleanup.status}`);
} catch (err) {
  check("storage endpoint reachable", false, String(err && err.message ? err.message : err));
}

console.log(failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
