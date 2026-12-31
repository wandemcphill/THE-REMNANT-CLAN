import { describe, expect, it } from "vitest";
import {
  cleanClanUsername,
  escapePostgresLikePattern,
  isValidAuthEmail,
  resolveAuthIdentifier,
  validateAuthCredentials,
  usernameBaseFromEmail,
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
  });

  it("escapes SQL LIKE wildcards in literal username lookups", () => {
    expect(escapePostgresLikePattern("john_smith")).toBe("john\\_smith");
    expect(escapePostgresLikePattern("a%b\\c")).toBe("a\\%b\\\\c");
  });

  it("derives a valid public username from an email address", () => {
    expect(usernameBaseFromEmail("Adewale.Lagos@example.com")).toBe("adewale.lagos");
    expect(usernameBaseFromEmail("ab@example.com")).toBe("member_ab");
    expect(usernameBaseFromEmail("...@example.com")).toBe("member_trc");
    expect(usernameBaseFromEmail("Very Long Local Part That Exceeds Thirty Two@example.com")).toHaveLength(32);
  });

  it("accepts a valid username and password pair", () => {
    expect(
      validateAuthCredentials({ username: "@clan.member-1", password: "secret1" })
    ).toEqual({ ok: true, username: "clan.member-1" });
  });

  it("resolves username and email login identifiers without exposing either value elsewhere", () => {
    expect(resolveAuthIdentifier("@clan.member-1")).toEqual({
      ok: true,
      kind: "username",
      value: "clan.member-1",
    });
    expect(resolveAuthIdentifier(" Clan.Member-1 ")).toEqual({
      ok: true,
      kind: "username",
      value: "Clan.Member-1",
    });
    expect(resolveAuthIdentifier("MEMBER@example.com")).toEqual({
      ok: true,
      kind: "email",
      value: "member@example.com",
    });
  });

  it("rejects malformed email identifiers and accepts valid email addresses", () => {
    expect(isValidAuthEmail("member@example.com")).toBe(true);
    expect(isValidAuthEmail("member@localhost")).toBe(false);
    expect(resolveAuthIdentifier("member@localhost").ok).toBe(false);
    expect(resolveAuthIdentifier("   ").ok).toBe(false);
  });
});
