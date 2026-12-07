import { describe, expect, it } from "vitest";
import {
  MAX_MULTIPART_OVERHEAD_BYTES,
  validateMultipartContentLength,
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
