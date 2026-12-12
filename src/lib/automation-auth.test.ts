import { afterEach, describe, expect, it } from "vitest";
import {
  bridgeTokenMatches,
  configuredBridgeToken,
  createServiceRoleClient,
  denyUnauthenticatedBridgeAccess,
  isAutomationAuthorized,
  resolveBridgeServiceAccess,
} from "@/lib/automation-auth";

const RETIRED = "trc-live-bridge-2026";
const LIVE = "trc-live-bridge-test-secret-7c3a";

const ENV_KEYS = [
  "TRC_LIVE_BRIDGE_TOKEN",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
  "CRON_SECRET",
  "TRC_AUTOMATION_SECRET",
] as const;

const saved: Record<(typeof ENV_KEYS)[number], string | undefined> = {
  TRC_LIVE_BRIDGE_TOKEN: undefined,
  SUPABASE_SERVICE_ROLE_KEY: undefined,
  NEXT_PUBLIC_SUPABASE_URL: undefined,
  CRON_SECRET: undefined,
  TRC_AUTOMATION_SECRET: undefined,
};

function snapshotEnv() {
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
  }
}

function restoreEnv() {
  for (const key of ENV_KEYS) {
    const value = saved[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function clearBridgeEnv() {
  delete process.env.TRC_LIVE_BRIDGE_TOKEN;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
}

snapshotEnv();
afterEach(() => {
  restoreEnv();
});

describe("configuredBridgeToken fail-closed", () => {
  it("returns null when TRC_LIVE_BRIDGE_TOKEN is unset or blank", () => {
    clearBridgeEnv();
    expect(configuredBridgeToken()).toBeNull();
    process.env.TRC_LIVE_BRIDGE_TOKEN = "   ";
    expect(configuredBridgeToken()).toBeNull();
  });

  it("rejects the retired published token even if set in env", () => {
    clearBridgeEnv();
    process.env.TRC_LIVE_BRIDGE_TOKEN = RETIRED;
    expect(configuredBridgeToken()).toBeNull();
  });

  it("accepts a non-retired configured token", () => {
    clearBridgeEnv();
    process.env.TRC_LIVE_BRIDGE_TOKEN = `  ${LIVE}  `;
    expect(configuredBridgeToken()).toBe(LIVE);
  });
});

describe("bridgeTokenMatches auth denials", () => {
  it("denies when server token is missing", () => {
    clearBridgeEnv();
    expect(bridgeTokenMatches(LIVE)).toBe(false);
    expect(bridgeTokenMatches(null)).toBe(false);
    expect(bridgeTokenMatches(undefined)).toBe(false);
    expect(bridgeTokenMatches("")).toBe(false);
  });

  it("denies retired token whether presented or configured", () => {
    clearBridgeEnv();
    process.env.TRC_LIVE_BRIDGE_TOKEN = LIVE;
    expect(bridgeTokenMatches(RETIRED)).toBe(false);

    process.env.TRC_LIVE_BRIDGE_TOKEN = RETIRED;
    expect(bridgeTokenMatches(RETIRED)).toBe(false);
    expect(bridgeTokenMatches(LIVE)).toBe(false);
  });

  it("denies length-mismatched and wrong tokens", () => {
    clearBridgeEnv();
    process.env.TRC_LIVE_BRIDGE_TOKEN = LIVE;
    expect(bridgeTokenMatches("short")).toBe(false);
    expect(bridgeTokenMatches(`${LIVE}-extra`)).toBe(false);
    expect(bridgeTokenMatches("trc-live-bridge-test-secret-XXXX")).toBe(false);
  });

  it("accepts only an exact live token match", () => {
    clearBridgeEnv();
    process.env.TRC_LIVE_BRIDGE_TOKEN = LIVE;
    expect(bridgeTokenMatches(LIVE)).toBe(true);
    expect(bridgeTokenMatches(` ${LIVE} `)).toBe(true);
  });
});

describe("createServiceRoleClient fail-closed", () => {
  it("returns null without URL or service-role key", () => {
    clearBridgeEnv();
    expect(createServiceRoleClient()).toBeNull();

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    expect(createServiceRoleClient()).toBeNull();

    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-test-key";
    expect(createServiceRoleClient()).toBeNull();
  });

  it("builds a client only when both URL and service-role key are set", () => {
    clearBridgeEnv();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-test-key";
    const client = createServiceRoleClient();
    expect(client).not.toBeNull();
  });
});

describe("resolveBridgeServiceAccess + denyUnauthenticatedBridgeAccess", () => {
  it("fail-closes unauthenticated callers without token or service role (401)", () => {
    clearBridgeEnv();
    const access = resolveBridgeServiceAccess(null);
    expect(access.bridgeOk).toBe(false);
    expect(access.service).toBeNull();
    expect(
      denyUnauthenticatedBridgeAccess({
        ...access,
        hasUserSession: false,
      })
    ).toEqual({ status: 401, error: "Authentication required" });
  });

  it("fail-closes wrong / retired bridge tokens without a session (401)", () => {
    clearBridgeEnv();
    process.env.TRC_LIVE_BRIDGE_TOKEN = LIVE;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-test-key";

    for (const presented of [null, "", "guess", RETIRED, `${LIVE}x`]) {
      const access = resolveBridgeServiceAccess(presented);
      expect(access.bridgeOk).toBe(false);
      expect(access.service).toBeNull();
      expect(
        denyUnauthenticatedBridgeAccess({
          ...access,
          hasUserSession: false,
        })
      ).toEqual({ status: 401, error: "Authentication required" });
    }
  });

  it("fail-closes matching bridge token without service role (503)", () => {
    clearBridgeEnv();
    process.env.TRC_LIVE_BRIDGE_TOKEN = LIVE;
    const access = resolveBridgeServiceAccess(LIVE);
    expect(access.bridgeOk).toBe(true);
    expect(access.service).toBeNull();
    expect(
      denyUnauthenticatedBridgeAccess({
        ...access,
        hasUserSession: false,
      })
    ).toEqual({
      status: 503,
      error:
        "The bridge token is configured, but this server has no service-role key.",
    });
  });

  it("allows bridge service writes only with token + service role", () => {
    clearBridgeEnv();
    process.env.TRC_LIVE_BRIDGE_TOKEN = LIVE;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-test-key";

    const access = resolveBridgeServiceAccess(LIVE);
    expect(access.bridgeOk).toBe(true);
    expect(access.service).not.toBeNull();
    expect(
      denyUnauthenticatedBridgeAccess({
        ...access,
        hasUserSession: false,
      })
    ).toBeNull();
  });

  it("does not deny when a user session is present (staff path continues)", () => {
    clearBridgeEnv();
    const access = resolveBridgeServiceAccess(null);
    expect(
      denyUnauthenticatedBridgeAccess({
        ...access,
        hasUserSession: true,
      })
    ).toBeNull();
  });
});

describe("isAutomationAuthorized", () => {
  it("fails closed when no cron/worker/bridge secret is configured", () => {
    clearBridgeEnv();
    delete process.env.CRON_SECRET;
    delete process.env.TRC_AUTOMATION_SECRET;
    const req = new Request("https://theremnantclan.com/api/messages/requests/expire", {
      headers: { authorization: `Bearer ${LIVE}` },
    });
    expect(isAutomationAuthorized(req)).toBe(false);
  });

  it("accepts a matching Bearer CRON_SECRET and rejects retired or wrong tokens", () => {
    clearBridgeEnv();
    process.env.CRON_SECRET = "cron-secret-9b1f";
    expect(
      isAutomationAuthorized(
        new Request("https://theremnantclan.com/api/messages/requests/expire", {
          headers: { authorization: "Bearer cron-secret-9b1f" },
        })
      )
    ).toBe(true);
    expect(
      isAutomationAuthorized(
        new Request("https://theremnantclan.com/api/messages/requests/expire", {
          headers: { authorization: `Bearer ${RETIRED}` },
        })
      )
    ).toBe(false);
  });
});
