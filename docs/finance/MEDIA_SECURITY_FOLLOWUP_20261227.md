# Media security follow-up — post PR #16

**Branch:** `fix/trc-media-security-followup`  
**Base:** `main` @ PR #16 merge  
**Migration:** `20261227_trc_media_intent_photo_text_column_guard.sql`

## Fixes

1. Full Cloudinary public id `trc/battle/{basename}` reserved on intent via service-role only.
2. `photo_text` rejects video-like URLs / Cloudinary video delivery paths.
3. The forward media guard protects INSERT and UPDATE. It authorizes protected-column writes only when `current_user` is the dedicated NOLOGIN owner `trc_box_media_writer`; the caller-settable `trc.trusted_rpc` setting is not trusted.

## Local harness

Requires `TRC_HARNESS_ENV=local`, a loopback URL, and an allowlisted database (`trc_test` / `trc_media_test`). After connect, `inet_server_addr()` must be loopback, or the URL must be user `trc` on port `55432` with both client and server addresses on the Docker bridge `172.17.` (`trc-integrity-pg`). Other private addresses are refused. A tunnel that presents the remote server as `127.0.0.1` is not distinguishable from host-local Postgres.

## Additional forward repair — December 28, 2026

Migration: `20261228_trc_media_photo_insert_guard.sql`.

- The local migration helper now requires `TRC_HARNESS_ENV=local`, a PostgreSQL URL on a loopback host, an allowlisted disposable database name, and verifies `inet_server_addr()` plus `current_database()` after connecting before it applies any SQL.
- The local database harness performs the same connected-endpoint verification.
- The Box media trigger protects both INSERT and UPDATE. Direct inserts containing battle media fields are refused. `trc_box_submit_entry` is owned by the NOLOGIN role `trc_box_media_writer`. The invoker trigger allows a media change only when `current_user` is that role. `authenticated` is not a member of the role. A session setting such as `trc.trusted_rpc` is not authorisation. Other SECURITY DEFINER functions that remain owned by the migration role cannot write those columns. A table owner can still disable the trigger.
- The `photo_text` submission path now rejects common video formats, Cloudinary video/raw delivery paths, stream/manifest paths, video format query values, non-HTTPS URLs, and URLs that do not use an image delivery path or recognised image-file extension. Optional thumbnails must also pass the image URL check.
- The harness now covers extensionless video paths, video format query values, untyped media URLs, direct authenticated INSERT/UPDATE attempts, and ordinary status updates as the authenticated database role.
- Photo URL validation is URL/path-based, not remote byte-level MIME inspection. It cannot prove the bytes behind an HTTPS URL whose path uses a real image extension or Cloudinary `image/upload`. A video extension embedded before a trailing image extension is rejected. Provider-side content verification would be required for a stronger guarantee.

**Latest CI execution — run #26:** Commit `e6de7279a8a96dcd095a2e2788ff36a4c3317416` passed clean `npm ci`, Vitest (17 files / 84 tests), `tsc --noEmit`, and the Next.js production build. The disposable PostgreSQL 16 media harness completed with 48 PASS, 0 FAIL and 0 SKIP, including GUC spoof rejection, direct authenticated insert/update rejection, media-writer ownership checks, legitimate photo/video flows, and TikTok replay/concurrency checks. The job removed its disposable database container. No remote database or deployment was used. Photo checks remain URL/path-based, not byte-level content inspection.

## Local harness safety hardening

- The media integrity harness accepts only `TRC_LOCAL_DATABASE_URL` with `TRC_HARNESS_ENV=local`; the optional staging URL path has been removed.
- Missing local database configuration exits non-zero instead of reporting skipped database checks as a successful run.
- The apply helper independently checks the URL protocol, loopback host, allowlisted disposable database, actual connected database, and supported local PostgreSQL endpoint.
- These checks do not establish byte-level verification of remote media content.

## Reproducible harness dependency resolution

- Added `pg@8.23.1` as a pinned root development dependency.
- Added the matching npm lockfile package records, resolved tarball URLs, and integrity hashes for the driver and its dependency closure.
- Added `.github/workflows/trc-pr-validation.yml` to require clean `npm ci`, unit tests, TypeScript validation and a production build on PR updates.
- The workflow does not deploy or access Supabase. PostgreSQL integration harnesses remain restricted to explicit disposable local databases.
