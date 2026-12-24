import { describe, expect, it } from "vitest";
import { friendlyAuthError } from "@/lib/auth/auth-messages";

describe("friendly auth errors", () => {
  it("explains weak passwords with a useful next step", () => {
    expect(
      friendlyAuthError(
        new Error("Password is known to be weak and easy to guess, please choose a different one."),
        "register"
      )
    ).toContain("longer, unique password");
  });

  it("helps people recover from an already-used username", () => {
    expect(
      friendlyAuthError(new Error("User already registered"), "register")
    ).toContain("switch to Sign In");
  });

  it("keeps the sign-in failure understandable", () => {
    expect(
      friendlyAuthError(new Error("Invalid login credentials"), "login")
    ).toContain("do not match");
  });
});
