export const MAX_MULTIPART_OVERHEAD_BYTES = 64 * 1024;

export type MultipartContentLengthResult =
  | { ok: true }
  | { ok: false; reason: "invalid" | "too_large" };

/**
 * Reject a known oversized multipart request before request.formData() parses
 * and buffers its parts. Missing Content-Length is left to the platform's
 * request-body enforcement; this helper is an early guard, not a streaming
 * body limiter.
 */
export function validateMultipartContentLength(
  contentLength: string | null,
  maximumFileBytes: number
): MultipartContentLengthResult {
  if (contentLength === null) return { ok: true };

  const value = contentLength.trim();
  if (!/^\d+$/.test(value)) {
    return { ok: false, reason: "invalid" };
  }

  const totalBytes = Number(value);
  if (!Number.isSafeInteger(totalBytes) || totalBytes < 0) {
    return { ok: false, reason: "invalid" };
  }

  if (totalBytes > maximumFileBytes + MAX_MULTIPART_OVERHEAD_BYTES) {
    return { ok: false, reason: "too_large" };
  }

  return { ok: true };
}
