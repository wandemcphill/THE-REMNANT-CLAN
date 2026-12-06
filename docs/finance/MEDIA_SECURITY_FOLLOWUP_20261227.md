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
