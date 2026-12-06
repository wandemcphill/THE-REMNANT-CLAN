# Media security follow-up — post PR #16

**Branch:** `fix/trc-media-security-followup`  
**Base:** `main` @ PR #16 merge  
**Migration:** `20261227_trc_media_intent_photo_text_column_guard.sql`

## Fixes

1. Full Cloudinary public id `trc/battle/{basename}` reserved on intent via service-role only.
2. `photo_text` rejects video-like URLs / Cloudinary video delivery paths.
3. BEFORE UPDATE trigger blocks direct media-column changes unless `trc.trusted_rpc=1`.

## Local harness

Requires `TRC_HARNESS_ENV=local`, loopback host, allowlisted DB (`trc_test` / `trc_media_test`).

## Additional forward repair — December 28, 2026

Migration: `20261228_trc_media_photo_insert_guard.sql`.

- The local migration helper now requires `TRC_HARNESS_ENV=local`, a PostgreSQL URL on a loopback host, an allowlisted disposable database name, and verifies `inet_server_addr()` plus `current_database()` after connecting before it applies any SQL.
- The local database harness performs the same connected-endpoint verification.
- The Box media trigger now protects both INSERT and UPDATE. Direct inserts containing battle media fields are refused; trusted `trc_box_submit_entry` remains the intended write path.
- The `photo_text` submission path now rejects common video formats, Cloudinary video/raw delivery paths, stream/manifest paths, video format query values, non-HTTPS URLs, and URLs that do not use an image delivery path or recognised image-file extension. Optional thumbnails must also pass the image URL check.
- The harness now covers extensionless video paths, video format query values, untyped media URLs, direct authenticated INSERT/UPDATE attempts, and ordinary status updates as the authenticated database role.
- Photo URL validation is URL/path-based, not remote byte-level MIME inspection. It cannot prove the content of an arbitrary external file that is deliberately mislabeled with an image extension; provider-side image verification would be required for that stronger guarantee.

**Execution status:** These additional forward-repair tests were added but have not been executed in this work session. Do not treat them as passing until the disposable local PostgreSQL harness and current-branch unit/type/build checks are run.
