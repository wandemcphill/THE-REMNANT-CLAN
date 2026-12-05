# KYC review procedure

## Upload

- Applicant uploads via `/traders/apply` using purpose `trader_kyc`.
- Durable private references belong in `trc_trader_documents.storage_path` under bucket `trc-trader-kyc`.
- Paths must not be public URLs and must not contain `..`.

## Review

1. Owner opens `/admin/traders`.
2. For each private document, click **View signed (2m)** → `POST /api/finance/kyc/document-url`.
3. API verifies platform-owner role, creates a short-lived signed URL, audits `kyc_document_viewed`.
4. Record decision with `trc_trader_review_application` (`approve` / `reject` / `request_info` / `suspend` / `freeze`) and a reason where required.

## Rules

- Non-owners cannot mint signed URLs.
- Applicant-supplied external document links are not trusted in the review UI.
- Suspended/frozen/rejected traders cannot publish offers or wholesale-buy.
