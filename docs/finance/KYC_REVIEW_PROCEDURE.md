# KYC review procedure

## Upload

- Applicant uploads via `/traders/apply` → `POST /api/finance/kyc/upload` into private bucket `trc-trader-kyc`.
- Allowed MIME: jpeg/png/webp/pdf; max 10 MB.
- Paths must match `trader/{auth.uid()}/…`, must not be public URLs, must not contain `..`.
- Do **not** use Cloudinary/R2 for identity documents.

## Review

1. Owner opens `/admin/traders`.
2. For each private document, click **View signed (2m)** → `POST /api/finance/kyc/document-url`.
3. API verifies platform-owner role, **records `kyc_document_viewed` first (fail closed)**, then creates a short-lived signed URL.
4. Record decision with `trc_trader_review_application` (`approve` / `reject` / `request_info` / `suspend` / `freeze`) and a reason where required.

## Rules

- Non-owners cannot mint signed URLs.
- Storage reviewer SELECT policy was removed; downloads go through the audited signed URL only.
- Applicant-supplied external document links are not trusted in the review UI.
- Suspended/frozen/rejected traders cannot publish offers or wholesale-buy.
