import { describe, expect, it } from "vitest";
import {
  MAX_MULTIPART_OVERHEAD_BYTES,
  validateMultipartContentLength,
  parseMultipartFormDataBounded,
} from "@/lib/media/request-size";

describe("multipart request content-length guard", () => {
  const fileLimit = 10 * 1024 * 1024;

  it("allows missing Content-Length for platform-level body enforcement", () => {
    expect(validateMultipartContentLength(null, fileLimit)).toEqual({ ok: true });
  });

  it("allows a request at the file limit plus multipart overhead", () => {
    expect(
      validateMultipartContentLength(
        String(fileLimit + MAX_MULTIPART_OVERHEAD_BYTES),
        fileLimit
      )
    ).toEqual({ ok: true });
  });

  it("rejects a known request larger than the file limit plus overhead", () => {
    expect(
      validateMultipartContentLength(
        String(fileLimit + MAX_MULTIPART_OVERHEAD_BYTES + 1),
        fileLimit
      )
    ).toEqual({ ok: false, reason: "too_large" });
  });

  it.each(["", "-1", "1.5", "1e6", "NaN", "9007199254740992"])(
    "rejects invalid Content-Length values: %s",
    (value) => {
      expect(validateMultipartContentLength(value, fileLimit)).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
  );
});


describe("bounded streaming multipart parsing", () => {
  it("parses valid multipart fields without a Content-Length header", async () => {
    const boundary = "trc-test-boundary";
    const payload = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="purpose"',
      "",
      "feed",
      `--${boundary}--`,
      "",
    ].join("\r\n");
    const request = new Request("https://trc.test/api/upload", {
      method: "POST",
      headers: {
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      body: payload,
    });

    expect(request.headers.get("content-length")).toBeNull();
    const parsed = await parseMultipartFormDataBounded(request, 1024);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.formData.get("purpose")).toBe("feed");
  });

  it("stops a streamed body that exceeds the cap without Content-Length", async () => {
    const boundary = "trc-oversize-boundary";
    const oversizedChunk = new Uint8Array(
      8 + MAX_MULTIPART_OVERHEAD_BYTES + 1
    );
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(oversizedChunk);
        controller.close();
      },
    });
    const request = new Request("https://trc.test/api/upload", {
      method: "POST",
      headers: {
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      body,
      duplex: "half",
    } as RequestInit & { duplex: "half" });

    expect(request.headers.get("content-length")).toBeNull();
    await expect(parseMultipartFormDataBounded(request, 8)).resolves.toEqual({
      ok: false,
      reason: "too_large",
    });
  });
});
