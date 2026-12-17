import { describe, expect, it } from "vitest";
import { LUDO_TAB_IDS, parseTab } from "./tabs";

describe("parseTab", () => {
  it("accepts every known tab and falls back to quick play", () => {
    for (const id of LUDO_TAB_IDS) expect(parseTab(id)).toBe(id);
    expect(parseTab(undefined)).toBe("quick");
    expect(parseTab(null)).toBe("quick");
    expect(parseTab("admin")).toBe("quick");
    expect(parseTab("__proto__")).toBe("quick");
  });
});
