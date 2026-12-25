import { describe, expect, it } from "vitest";
import {
  cleanClanUsername,
  validateAuthCredentials,
} from "@/lib/auth/auth-credentials";

describe("auth credentials", () => {
  it("strips leading @ and validates username shape", () => {
    expect(cleanClanUsername(" @adewale_lagos ")).toBe("adewale_lagos");
    expect(
      validateAuthCredentials({ username: "ab", password: "secret1" }).ok
    ).toBe(false);
    expect(
      validateAuthCredentials({ username: "ok_user", password: "12345" })
    ).toMatchObject({ ok: false, code: "password_too_short" });
    expect(validateAuthCredentials({ username: "ok_user", password: "banana" }).ok).toBe(true);
    expect(validateAuthCredentials({ username: "ok_user", password: "sun moon" }).ok).toBe(true);
    expect(validateAuthCredentials({ username: "ok_user", password: "a1!xyz" }).ok).toBe(true);
    expect(validateAuthCredentials({ username: "ok_user", password: "banana" }).ok).toBe(true);
    expect(validateAuthCredentials({ username: "ok_user", password: "sun moon" }).ok).toBe(true);
    expect(validateAuthCredentials({ username: "ok_user", password: "a1!xyz" }).ok).toBe(true);
  });

  it("accepts a valid username and password pair", () => {
    expect(
      validateAuthCredentials({ username: "@clan.member-1", password: "secret1" })
    ).toEqual({ ok: true, username: "clan.member-1" });
  });
});
