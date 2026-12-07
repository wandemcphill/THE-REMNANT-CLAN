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


export type BoundedMultipartParseResult =
  | { ok: true; formData: FormData }
  | { ok: false; reason: "invalid" | "too_large" };

/**
 * Count streamed request bytes and stop reading once the multipart body exceeds
 * the maximum file size plus a small allowance for boundaries and form fields.
 * This also protects requests that omit Content-Length.
 */
export async function parseMultipartFormDataBounded(
  request: Request,
  maximumFileBytes: number
): Promise<BoundedMultipartParseResult> {
  const declaredSize = validateMultipartContentLength(
    request.headers.get("content-length"),
    maximumFileBytes
  );
  if (!declaredSize.ok) return declaredSize;

  const source = request.body;
  if (!source) return { ok: false, reason: "invalid" };

  const reader = source.getReader();
  const maximumRequestBytes =
    maximumFileBytes + MAX_MULTIPART_OVERHEAD_BYTES;
  let totalBytes = 0;
  let tooLarge = false;
  let streamFinished = false;

  const boundedBody = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await reader.read();
        if (next.done) {
          streamFinished = true;
          controller.close();
          return;
        }

        totalBytes += next.value.byteLength;
        if (totalBytes > maximumRequestBytes) {
          tooLarge = true;
          await reader.cancel("Multipart request exceeded its byte limit").catch(() => undefined);
          controller.error(new Error("Multipart request body too large"));
          return;
        }

        controller.enqueue(next.value);
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel(reason) {
      await reader.cancel(reason);
    },
  });

  try {
    const boundedRequest = new Request(request.url, {
      method: request.method,
      headers: request.headers,
      body: boundedBody,
      duplex: "half",
    } as RequestInit & { duplex: "half" });
    const formData = await boundedRequest.formData();
    return { ok: true, formData };
  } catch {
    return {
      ok: false,
      reason: tooLarge ? "too_large" : "invalid",
    };
  } finally {
    if (!streamFinished && !tooLarge) {
      await reader.cancel("Multipart parsing finished").catch(() => undefined);
    }
    reader.releaseLock();
  }
}
